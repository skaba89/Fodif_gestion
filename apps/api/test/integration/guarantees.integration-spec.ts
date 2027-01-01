/** Guarantees against a real PostgreSQL database: coverage, envelope, maker-checker, concurrency, audit. */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { FinancingsRepository } from '../../src/financings/financings.repository';
import { GuaranteesRepository } from '../../src/guarantees/guarantees.repository';
import { ProgramsRepository } from '../../src/programs/programs.repository';
import { seedEligibleDossier, seedPartnerBank, seedUser } from './support/fixtures';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';

describe('Guarantees (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let guarantees: GuaranteesRepository;
  let financings: FinancingsRepository;
  let programs: ProgramsRepository;
  let maker: string;
  let checker: string;
  let banqueId: string;

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    guarantees = new GuaranteesRepository(integrationDb.db);
    financings = new FinancingsRepository(integrationDb.db);
    programs = new ProgramsRepository(integrationDb.db);
  }, 120_000);

  afterAll(async () => integrationDb.stop());

  beforeEach(async () => {
    await integrationDb.reset();
    maker = (await seedUser(integrationDb.pool)).id;
    checker = (await seedUser(integrationDb.pool)).id;
    banqueId = (await seedPartnerBank(integrationDb.pool)).id;
  });

  async function programme(enveloppe: string | null, type: string | null = 'GARANTIE') {
    return (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO programmes_fodip (code, nom, enveloppe_totale, type_produit) VALUES ($1, 'Programme garantie', $2, $3) RETURNING id`,
      [`GAR-${randomUUID().slice(0, 8)}`, enveloppe, type],
    )).rows[0].id;
  }
  async function approved(programmeId: string, montantApprouve = 1_000_000) {
    const { dossierId } = await seedEligibleDossier(integrationDb.pool, { montantApprouve });
    await integrationDb.pool.query('UPDATE dossiers_financement SET programme_id = $2 WHERE id = $1', [dossierId, programmeId]);
    return dossierId;
  }
  const propose = (dossierId: string, values: Partial<{ montantPret: number; quotitePct: number; dateEcheance: string; banqueId: string }> = {}) =>
    guarantees.propose(maker, {
      dossierId, banqueId, montantPret: 1_000_000, quotitePct: 50, sourceReference: 'Convention synthétique',
      dateEffet: '2027-01-01', dateEcheance: '2028-01-01', ...values,
    });
  const idOf = async (dossierId: string) => (await integrationDb.pool.query<{ id: string }>(
    `SELECT id FROM garanties WHERE dossier_id = $1 ORDER BY proposee_at DESC LIMIT 1`, [dossierId],
  )).rows[0].id;
  const engaged = async (programmeId: string) => ((await programs.getManagement(programmeId)) as unknown as { montantEngage: string }).montantEngage;

  it('goes from proposal to release with two people at each commitment, without creating a loan', async () => {
    const programmeId = await programme('1000000.00');
    const dossierId = await approved(programmeId);
    const proposed = await propose(dossierId, { montantPret: 999_999.99, quotitePct: 33.33 });
    expect(proposed.items[0]).toMatchObject({ statut: 'PROPOSEE', montantGaranti: '333300.00', dateEffet: '2027-01-01', dateEcheance: '2028-01-01' });
    expect(proposed.dossiers).toEqual([]);
    const id = await idOf(dossierId);

    await expect(guarantees.engage(maker, id, 'Auto-validation')).rejects.toBeInstanceOf(ConflictException);
    await expect(guarantees.engage(checker, id, 'Accord du comité')).resolves.toMatchObject({ synthese: { engagees: 1, montantEngage: '333300.00' } });
    expect(Number(await engaged(programmeId))).toBe(333_300);

    await guarantees.requestRelease(maker, id, 'Prêt remboursé');
    expect(Number(await engaged(programmeId))).toBe(333_300);
    await expect(guarantees.decideRelease(maker, id, true)).rejects.toBeInstanceOf(ConflictException);
    await guarantees.decideRelease(checker, id, false);
    await guarantees.requestRelease(maker, id, 'Prêt remboursé');
    await expect(guarantees.decideRelease(checker, id, true)).resolves.toMatchObject({ synthese: { engagees: 0 }, dossiers: [{ id: dossierId }] });
    expect(Number(await engaged(programmeId))).toBe(0);

    expect((await integrationDb.pool.query('SELECT 1 FROM financements')).rows).toHaveLength(0);
    const audit = await integrationDb.pool.query(`SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at`, [id]);
    expect(audit.rows.map((row) => row.action)).toEqual([
      'GUARANTEE_PROPOSED', 'GUARANTEE_ENGAGED', 'GUARANTEE_RELEASE_REQUESTED', 'GUARANTEE_RELEASE_CANCELLED',
      'GUARANTEE_RELEASE_REQUESTED', 'GUARANTEE_RELEASED',
    ]);
  });

  it('keeps loans and guarantees apart', async () => {
    const guaranteeFile = await approved(await programme(null));
    expect(await financings.findEligibleApplication(guaranteeFile)).toBeNull();
    expect((await financings.listEligibleApplications()).items).toEqual([]);

    for (const type of ['PRET_DIRECT', null]) {
      const loanFile = await approved(await programme(null, type));
      await expect(propose(loanFile)).rejects.toBeInstanceOf(ConflictException);
      expect(await financings.findEligibleApplication(loanFile)).not.toBeNull();
    }
  });

  it('refuses a loan above the committee decision, bad dates, an unknown bank and a second live guarantee', async () => {
    const dossierId = await approved(await programme(null));
    await expect(propose(dossierId, { montantPret: 1_000_000.01 })).rejects.toBeInstanceOf(ConflictException);
    await expect(propose(dossierId, { dateEcheance: '2027-01-01' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(propose(dossierId, { banqueId: maker })).rejects.toBeInstanceOf(BadRequestException);
    await expect(propose(dossierId, { montantPret: 0.01, quotitePct: 1 })).rejects.toBeInstanceOf(BadRequestException);

    const attempts = await Promise.allSettled([propose(dossierId), propose(dossierId)]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    await guarantees.refuse(checker, await idOf(dossierId), 'Dossier incomplet');
    await expect(propose(dossierId)).resolves.toBeDefined();
  });

  it('never exceeds the envelope, even with two simultaneous decisions', async () => {
    const programmeId = await programme('700000.00');
    const ids = [];
    for (let index = 0; index < 2; index += 1) {
      const dossierId = await approved(programmeId);
      await propose(dossierId);
      ids.push(await idOf(dossierId));
    }
    const decisions = await Promise.allSettled(ids.map((id) => guarantees.engage(checker, id, 'Accord du comité')));
    expect(decisions.filter((decision) => decision.status === 'fulfilled')).toHaveLength(1);
    expect(Number(await engaged(programmeId))).toBe(500_000);
    await expect(programs.updateProgram(maker, programmeId, { enveloppeTotale: 499_999.99 })).rejects.toBeInstanceOf(ConflictException);
  });

  it('protects terms, statuses and the second signature in the database itself', async () => {
    const dossierId = await approved(await programme(null));
    await propose(dossierId);
    const id = await idOf(dossierId);
    const refused = { code: '23514' };
    await expect(integrationDb.pool.query(`UPDATE garanties SET quotite_pct = 80 WHERE id = $1`, [id])).rejects.toMatchObject(refused);
    await expect(integrationDb.pool.query(`UPDATE garanties SET statut = 'LIBEREE' WHERE id = $1`, [id])).rejects.toMatchObject(refused);
    await expect(integrationDb.pool.query(
      `UPDATE garanties SET statut = 'ENGAGEE', decidee_par = proposee_par, decidee_at = NOW(), motif_decision = 'x' WHERE id = $1`, [id],
    )).rejects.toMatchObject(refused);
  });
});

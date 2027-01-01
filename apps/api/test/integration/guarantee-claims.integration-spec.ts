/** Claims, indemnities and recoveries against a real PostgreSQL database. */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { GuaranteeClaimsRepository } from '../../src/guarantees/guarantee-claims.repository';
import { GuaranteesRepository } from '../../src/guarantees/guarantees.repository';
import { ProgramsRepository } from '../../src/programs/programs.repository';
import { seedEligibleDossier, seedPartnerBank, seedUser } from './support/fixtures';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';

describe('Guarantee claims (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let guarantees: GuaranteesRepository;
  let claims: GuaranteeClaimsRepository;
  let programs: ProgramsRepository;
  let bankUser: string;
  let maker: string;
  let checker: string;
  let banqueId: string;
  let programmeId: string;
  let guaranteeId: string;

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    guarantees = new GuaranteesRepository(integrationDb.db);
    claims = new GuaranteeClaimsRepository(integrationDb.db);
    programs = new ProgramsRepository(integrationDb.db);
  }, 120_000);

  afterAll(async () => integrationDb.stop());

  beforeEach(async () => {
    await integrationDb.reset();
    [bankUser, maker, checker] = [
      (await seedUser(integrationDb.pool)).id, (await seedUser(integrationDb.pool)).id, (await seedUser(integrationDb.pool)).id,
    ];
    banqueId = (await seedPartnerBank(integrationDb.pool)).id;
    programmeId = (await integrationDb.pool.query<{ id: string }>(
      `INSERT INTO programmes_fodip (code, nom, enveloppe_totale, type_produit) VALUES ($1, 'Garantie', 500000, 'GARANTIE') RETURNING id`,
      [`GAR-${randomUUID().slice(0, 8)}`],
    )).rows[0].id;
    const { dossierId } = await seedEligibleDossier(integrationDb.pool, { montantApprouve: 1_000_000 });
    await integrationDb.pool.query('UPDATE dossiers_financement SET programme_id = $2 WHERE id = $1', [dossierId, programmeId]);
    const proposed = await guarantees.propose(maker, {
      dossierId, banqueId, montantPret: 1_000_000, quotitePct: 50, sourceReference: 'Convention synthétique',
      dateEffet: '2026-01-01', dateEcheance: '2030-01-01',
    });
    guaranteeId = proposed.items[0].id as string;
    await guarantees.engage(checker, guaranteeId, 'Accord du comité');
  });

  const declare = async (montantReclame = 500_000, reference: string = randomUUID(), dateDefaut = '2026-06-01', bank: string | null = banqueId) => {
    await claims.declare(bankUser, guaranteeId, { referenceBanque: reference, dateDefaut, montantReclame, motif: 'Défaut synthétique' }, bank);
    return (await integrationDb.pool.query<{ id: string }>('SELECT id FROM garantie_appels WHERE reference_banque = $1', [reference])).rows[0].id;
  };
  const accept = (claimId: string, montantAccepte: number) => claims.accept(maker, claimId, { montantAccepte, motif: 'Part justifiée' });
  const record = async (claimId: string, type: 'INDEMNISATION' | 'RECOUVREMENT', montant: number) => {
    const reference = randomUUID();
    await claims.record(maker, claimId, { type, montant, dateOperation: '2026-07-01', reference });
    return (await integrationDb.pool.query<{ id: string }>('SELECT id FROM garantie_operations WHERE reference = $1', [reference])).rows[0].id;
  };
  const engaged = async () => Number(((await programs.getManagement(programmeId)) as unknown as { montantEngage: string }).montantEngage);

  it('follows a partial claim to its release and keeps the paid indemnity in the envelope', async () => {
    const claimId = await declare(400_000.5);
    await expect(guarantees.requestRelease(maker, guaranteeId, 'Trop tôt pour libérer')).rejects.toBeInstanceOf(ConflictException);
    await expect(claims.accept(bankUser, claimId, { montantAccepte: 1, motif: 'Auto-décision' })).rejects.toBeInstanceOf(ConflictException);
    await accept(claimId, 300_000.25);

    const first = await record(claimId, 'INDEMNISATION', 100_000.25);
    await expect(claims.control(maker, first, true)).rejects.toBeInstanceOf(ConflictException);
    await expect(record(claimId, 'RECOUVREMENT', 1)).rejects.toBeInstanceOf(ConflictException);
    await claims.control(checker, first, true);
    await expect(guarantees.requestRelease(maker, guaranteeId, 'Indemnité incomplète')).rejects.toBeInstanceOf(ConflictException);
    await expect(record(claimId, 'INDEMNISATION', 200_000.01)).rejects.toBeInstanceOf(ConflictException);
    await claims.control(checker, await record(claimId, 'INDEMNISATION', 200_000), true);
    await claims.control(checker, await record(claimId, 'RECOUVREMENT', 50_000), true);
    expect(await engaged()).toBe(500_000);

    await guarantees.requestRelease(maker, guaranteeId, 'Dossier soldé');
    await guarantees.decideRelease(checker, guaranteeId, true);
    expect(await engaged()).toBe(300_000.25);
    await expect(record(claimId, 'RECOUVREMENT', 250_000.25)).resolves.toBeDefined();
    await expect(record(claimId, 'RECOUVREMENT', 0.01)).rejects.toBeInstanceOf(ConflictException);

    const overview = await guarantees.overview();
    expect(overview.items[0].appels).toMatchObject([{ montantReclame: '400000.50', montantAccepte: '300000.25', operations: [{ montant: '100000.25' }, {}, {}, {}] }]);
    const audit = await integrationDb.pool.query(`SELECT 1 FROM audit_logs WHERE entity_id = $1`, [guaranteeId]);
    expect(audit.rows).toHaveLength(13);
  });

  it('isolates banks and hides FODIP accounts', async () => {
    const otherBank = (await seedPartnerBank(integrationDb.pool)).id;
    await expect(declare(1, 'AUTRE', '2026-06-01', otherBank)).rejects.toBeInstanceOf(NotFoundException);
    expect((await guarantees.listForBank(otherBank)).items).toEqual([]);
    const own = (await guarantees.listForBank(banqueId)).items;
    expect(own).toHaveLength(1);
    expect(JSON.stringify(own)).not.toContain('@');
  });

  it('refuses claims out of the period, above the cover or declared twice', async () => {
    await expect(declare(1, 'A', '2025-12-31')).rejects.toBeInstanceOf(BadRequestException);
    await expect(declare(1, 'B', '2029-12-31')).rejects.toBeInstanceOf(BadRequestException);
    await expect(declare(500_000.01, 'C')).rejects.toBeInstanceOf(BadRequestException);
    await declare(1, 'D');
    await expect(declare(1, 'D')).rejects.toBeInstanceOf(ConflictException);
  });

  it('never accepts or pays more than the cover under concurrency', async () => {
    const [first, second] = [await declare(300_000), await declare(300_000)];
    const decisions = await Promise.allSettled([accept(first, 300_000), accept(second, 300_000)]);
    expect(decisions.filter((decision) => decision.status === 'fulfilled')).toHaveLength(1);
    const accepted = decisions[0].status === 'fulfilled' ? first : second;
    const payments = await Promise.allSettled([record(accepted, 'INDEMNISATION', 200_000), record(accepted, 'INDEMNISATION', 200_000)]);
    expect(payments.filter((payment) => payment.status === 'fulfilled')).toHaveLength(1);
  });

  it('frees a rejected entry and protects decisions in the database itself', async () => {
    const claimId = await declare(100);
    await accept(claimId, 100);
    await claims.control(maker, await record(claimId, 'INDEMNISATION', 100), false);
    const operation = await record(claimId, 'INDEMNISATION', 100);
    const refused = { code: '23514' };
    await expect(integrationDb.pool.query('UPDATE garantie_operations SET montant = 1 WHERE id = $1', [operation])).rejects.toMatchObject(refused);
    await expect(integrationDb.pool.query(
      `UPDATE garantie_operations SET statut = 'VALIDEE', controle_par = saisie_par, controle_at = NOW() WHERE id = $1`, [operation],
    )).rejects.toMatchObject(refused);
    await expect(integrationDb.pool.query('UPDATE garantie_appels SET montant_accepte = 50 WHERE id = $1', [claimId])).rejects.toMatchObject(refused);
  });
});

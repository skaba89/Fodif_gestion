/** Products and bank credit lines of a programme, against a real PostgreSQL. */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BankLinesRepository } from '../../src/programs/bank-lines.repository';
import { ProgramsRepository } from '../../src/programs/programs.repository';
import { seedEditableDossier, seedPartnerBank, seedUser } from './support/fixtures';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';

describe('Programme products and bank lines (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let lines: BankLinesRepository;
  let programs: ProgramsRepository;
  let maker: string;
  let checker: string;
  let bankId: string;

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    lines = new BankLinesRepository(integrationDb.db);
    programs = new ProgramsRepository(integrationDb.db);
  }, 120_000);

  afterAll(async () => { await integrationDb.stop(); });

  beforeEach(async () => {
    await integrationDb.reset();
    maker = (await seedUser(integrationDb.pool)).id;
    checker = (await seedUser(integrationDb.pool)).id;
    bankId = (await seedPartnerBank(integrationDb.pool)).id;
  });

  async function programme(enveloppeTotale: number | null = 1_000_000) {
    const created = await programs.createProgram(maker, {
      code: `LIGNE-${randomUUID().slice(0, 8).toUpperCase()}`, nom: 'Programme lignes', enveloppeTotale, typeProduit: 'GARANTIE',
    }) as unknown as { id: string };
    return created.id;
  }

  async function draft(programId: string, montant: number, overrides: Record<string, unknown> = {}) {
    const referenceConvention = `CONV-${randomUUID().slice(0, 8)}`;
    const view = await lines.create(maker, programId, {
      partenaireBancaireId: bankId, referenceConvention, sourceReference: 'Donnée de test',
      montant, effectiveFrom: '2027-01-01', ...overrides,
    });
    return view.items.find((item) => item.referenceConvention === referenceConvention)!.id as string;
  }

  const statusOf = async (programId: string, id: string) =>
    (await lines.list(programId)).items.find((item) => item.id === id)?.statut;

  it('requires a second actor, keeps calendar dates intact and audits each step', async () => {
    const programId = await programme();
    const id = await draft(programId, 400_000, { effectiveTo: '2027-12-31' });
    await expect(lines.approve(maker, programId, id)).rejects.toBeInstanceOf(ConflictException);
    await lines.approve(checker, programId, id);
    expect((await lines.list(programId)).items[0]).toMatchObject({
      statut: 'VALIDEE', montant: '400000.00', effectiveFrom: '2027-01-01', effectiveTo: '2027-12-31',
    });
    const audit = await integrationDb.pool.query('SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at', [id]);
    expect(audit.rows.map((row) => row.action)).toEqual(['PROGRAM_BANK_LINE_CREATED', 'PROGRAM_BANK_LINE_APPROVED']);
  });

  it('validates lines up to the exact envelope, and an archived line frees its amount', async () => {
    const programId = await programme();
    const first = await draft(programId, 600_000);
    const second = await draft(programId, 400_000);
    const excess = await draft(programId, 1);
    await lines.approve(checker, programId, first);
    await lines.approve(checker, programId, second);
    await expect(lines.approve(checker, programId, excess)).rejects.toBeInstanceOf(ConflictException);
    await lines.archive(checker, programId, second);
    await lines.approve(checker, programId, excess);
    await expect(lines.archive(checker, programId, second)).rejects.toBeInstanceOf(ConflictException);
  });

  it('never validates two concurrent lines against the same balance', async () => {
    const programId = await programme();
    const ids = [await draft(programId, 600_000), await draft(programId, 600_000)];
    const results = await Promise.allSettled(ids.map((id) => lines.approve(checker, programId, id)));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const statuses = await Promise.all(ids.map((id) => statusOf(programId, id)));
    expect(statuses.sort()).toEqual(['BROUILLON', 'VALIDEE']);
  });

  it('refuses an envelope below the validated lines', async () => {
    const programId = await programme();
    await lines.approve(checker, programId, await draft(programId, 600_000));
    await expect(programs.updateProgram(maker, programId, { enveloppeTotale: 599_999.99 })).rejects.toBeInstanceOf(ConflictException);
    await expect(programs.updateProgram(maker, programId, { enveloppeTotale: 600_000 })).resolves.toBeDefined();
  });

  it('rejects duplicates, inverted dates, unknown banks and a line of another programme', async () => {
    const programId = await programme();
    const otherId = await programme();
    await lines.create(maker, programId, { partenaireBancaireId: bankId, referenceConvention: 'DOUBLE', sourceReference: 'Test', montant: 10, effectiveFrom: '2027-01-01' });
    await expect(lines.create(maker, programId, { partenaireBancaireId: bankId, referenceConvention: 'DOUBLE', sourceReference: 'Test', montant: 10, effectiveFrom: '2027-01-01' }))
      .rejects.toBeInstanceOf(ConflictException);
    await expect(draft(programId, 10, { effectiveTo: '2026-12-31' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(draft(programId, 10, { partenaireBancaireId: randomUUID() })).rejects.toBeInstanceOf(BadRequestException);
    await expect(lines.approve(checker, otherId, await draft(programId, 10))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('protects the terms of a line in the database itself', async () => {
    const programId = await programme();
    const id = await draft(programId, 1_000);
    await expect(integrationDb.pool.query('UPDATE programme_lignes_bancaires SET montant = 2000 WHERE id = $1', [id])).rejects.toThrow('cannot be modified');
    await expect(integrationDb.pool.query(
      `UPDATE programme_lignes_bancaires SET statut = 'VALIDEE', approved_by = prepared_by, approved_at = NOW() WHERE id = $1`, [id],
    )).rejects.toThrow('ck_programme_ligne_maker_checker');
  });

  it('lets a product be qualified once, then freezes it when files are submitted', async () => {
    const programId = await programme();
    await expect(programs.updateProgram(maker, programId, { typeProduit: 'PRET_DIRECT' })).resolves.toMatchObject({ typeProduit: 'PRET_DIRECT' });
    const dossier = await seedEditableDossier(integrationDb.pool, { statut: 'SOUMIS' });
    await integrationDb.pool.query('UPDATE dossiers_financement SET programme_id = $2 WHERE id = $1', [dossier.dossierId, programId]);
    await expect(programs.updateProgram(maker, programId, { typeProduit: 'GARANTIE' })).rejects.toBeInstanceOf(ConflictException);
    await expect(programs.updateProgram(maker, programId, { nom: 'Nom corrigé' })).resolves.toMatchObject({ typeProduit: 'PRET_DIRECT' });
  });
});

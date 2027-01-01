/** Statement imports against a real PostgreSQL database: maker-checker, duplicates, concurrency, audit. */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../../src/auth/auth-user.interface';
import { STATEMENT_HEADER } from '../../src/reconciliations/statement-csv';
import { StatementImportsController } from '../../src/reconciliations/statement-imports.controller';
import { StatementImportsRepository } from '../../src/reconciliations/statement-imports.repository';
import { seedPartnerBank, seedUser } from './support/fixtures';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';

type Actor = Request & { user: AuthenticatedUser };

describe('Bank statement imports (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let imports: StatementImportsController;
  let maker: Actor;
  let checker: Actor;
  let bankId: string;

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    imports = new StatementImportsController(new StatementImportsRepository(integrationDb.db));
  }, 120_000);

  afterAll(async () => integrationDb.stop());

  beforeEach(async () => {
    await integrationDb.reset();
    maker = { user: { sub: (await seedUser(integrationDb.pool)).id } } as Actor;
    checker = { user: { sub: (await seedUser(integrationDb.pool)).id } } as Actor;
    bankId = (await seedPartnerBank(integrationDb.pool)).id;
  });

  const upload = (rows: string[], banqueId = bankId) => imports.create(maker, {
    banqueId, nomFichier: 'releve.csv', contenu: [STATEMENT_HEADER, ...rows].join('\n'),
  });
  const movements = async () => (await integrationDb.pool.query(
    `SELECT reference_externe AS reference, montant, lot_import AS lot, created_by AS auteur FROM mouvements_bancaires ORDER BY 1`,
  )).rows;
  const FIRST = 'R-1;2026-12-01;2026-12-02;DEBIT;1500000,50;Décaissement';
  const SECOND = 'R-2;2026-12-02;;CREDIT;60000;';

  it('creates movements only after a second account has controlled the file', async () => {
    const pending = await upload([FIRST, SECOND]);
    expect(pending).toMatchObject({ statut: 'EN_CONTROLE', nbLignes: 2, totalDebit: '1500000.50', totalCredit: '60000.00' });
    expect(pending.lignes).toMatchObject([
      { reference: 'R-1', dateOperation: '2026-12-01', montant: '1500000.50', controle: 'NOUVEAU' }, { reference: 'R-2', controle: 'NOUVEAU' },
    ]);
    await expect(imports.integrate(maker, pending.id)).rejects.toBeInstanceOf(ConflictException);
    expect(await movements()).toEqual([]);

    await expect(imports.integrate(checker, pending.id)).resolves.toMatchObject({ statut: 'INTEGRE', nbIntegrees: 2 });
    expect(await movements()).toEqual([
      { reference: 'R-1', montant: '1500000.50', lot: pending.id, auteur: maker.user.sub },
      { reference: 'R-2', montant: '60000.00', lot: pending.id, auteur: maker.user.sub },
    ]);
    const matches = await integrationDb.pool.query(`SELECT 1 FROM rapprochements_bancaires`);
    expect(matches.rows).toHaveLength(0);
    const audit = await integrationDb.pool.query(`SELECT action, utilisateur_id AS "userId" FROM audit_logs WHERE entity_id = $1 ORDER BY created_at`, [pending.id]);
    expect(audit.rows).toEqual([
      { action: 'IMPORT_BANK_STATEMENT', userId: maker.user.sub }, { action: 'INTEGRATE_BANK_STATEMENT', userId: checker.user.sub },
    ]);
  });

  it('refuses the same file twice for a bank, accepts it for another bank or after a rejection', async () => {
    const first = await upload([FIRST]);
    await expect(upload([FIRST])).rejects.toBeInstanceOf(ConflictException);
    await expect(upload([FIRST], (await seedPartnerBank(integrationDb.pool)).id)).resolves.toMatchObject({ statut: 'EN_CONTROLE' });

    await expect(imports.reject(maker, first.id, { motif: 'Mauvais fichier' })).resolves.toMatchObject({ statut: 'REJETE', motifRejet: 'Mauvais fichier' });
    await expect(imports.integrate(checker, first.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(upload([FIRST])).resolves.toMatchObject({ statut: 'EN_CONTROLE' });
    expect(await movements()).toEqual([]);
  });

  it('skips movements already present and refuses the whole file when one differs', async () => {
    await imports.integrate(checker, (await upload([FIRST])).id);
    const overlap = await upload([FIRST, SECOND]);
    expect(overlap.lignes.map((line: { controle: string }) => line.controle)).toEqual(['DEJA_PRESENT', 'NOUVEAU']);
    await expect(imports.integrate(checker, overlap.id)).resolves.toMatchObject({ nbIntegrees: 1 });

    const different = await upload(['R-1;2026-12-01;;DEBIT;1500000,51;', 'R-3;2026-12-03;;DEBIT;5;']);
    expect(different.lignes[0].controle).toBe('DIFFERENT');
    await expect(imports.integrate(checker, different.id)).rejects.toThrow('R-1');
    expect((await movements()).map((movement) => movement.reference)).toEqual(['R-1', 'R-2']);
    await expect(imports.find(different.id)).resolves.toMatchObject({ statut: 'EN_CONTROLE' });
  });

  it('keeps one result under concurrency', async () => {
    const uploads = await Promise.allSettled([upload([FIRST]), upload([FIRST])]);
    const created = uploads.filter((result) => result.status === 'fulfilled');
    expect(created).toHaveLength(1);
    const id = (created[0] as PromiseFulfilledResult<{ id: string }>).value.id;
    const controls = await Promise.allSettled([imports.integrate(checker, id), imports.integrate(checker, id), imports.reject(maker, id, { motif: 'Annulation' })]);
    expect(controls.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect((await movements()).length).toBeLessThanOrEqual(1);
  });

  it('integrates once when two other accounts control the same import together', async () => {
    const other = { user: { sub: (await seedUser(integrationDb.pool)).id } } as Actor;
    const { id } = await upload([FIRST, SECOND]);
    const controls = await Promise.allSettled([imports.integrate(checker, id), imports.integrate(other, id)]);
    expect(controls.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect((controls.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
    expect(await movements()).toHaveLength(2);
    const audit = await integrationDb.pool.query(`SELECT 1 FROM audit_logs WHERE action = 'INTEGRATE_BANK_STATEMENT'`);
    expect(audit.rows).toHaveLength(1);
  });

  it('integrates two overlapping files at the same time, in any row order, without a duplicate or a deadlock', async () => {
    const rows = Array.from({ length: 400 }, (_, index) => `R-${1000 + index};2026-12-01;;DEBIT;${index + 1};`);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await integrationDb.pool.query('TRUNCATE mouvements_bancaires, imports_releves_bancaires CASCADE');
      const [first, second] = [await upload(rows), await upload([...rows].reverse())];
      const done = await Promise.all([imports.integrate(checker, first.id), imports.integrate(checker, second.id)]) as unknown as { nbIntegrees: number }[];
      expect(done[0].nbIntegrees + done[1].nbIntegrees).toBe(400);
      expect(await movements()).toHaveLength(400);
    }
  });

  it('creates no second movement when the same statement comes back with a BOM and Windows line endings', async () => {
    const contenu = [STATEMENT_HEADER, FIRST, SECOND].join('\n');
    await imports.integrate(checker, (await upload([FIRST, SECOND])).id);
    const again = await imports.create(maker, { banqueId: bankId, nomFichier: 'copie.csv', contenu: `\uFEFF${contenu.replace(/\n/g, '\r\n')}\r\n` });
    expect(again.lignes.map((line: { controle: string }) => line.controle)).toEqual(['DEJA_PRESENT', 'DEJA_PRESENT']);
    await expect(imports.integrate(checker, again.id)).resolves.toMatchObject({ nbIntegrees: 0 });
    expect(await movements()).toHaveLength(2);
  });

  it('refuses invalid files, unknown banks and any later change, even in SQL', async () => {
    await expect(upload(['R-1;2026-12-01;;DEBIT;-1;'])).rejects.toBeInstanceOf(BadRequestException);
    await expect(upload([FIRST], maker.user.sub)).rejects.toBeInstanceOf(NotFoundException);
    const pending = await upload([FIRST]);
    await expect(integrationDb.pool.query(`UPDATE imports_releves_bancaires SET total_debit = 1 WHERE id = $1`, [pending.id])).rejects.toMatchObject({ code: '23514' });
    await expect(integrationDb.pool.query(
      `UPDATE imports_releves_bancaires SET statut = 'INTEGRE', controle_par = importe_par, controle_at = NOW() WHERE id = $1`, [pending.id],
    )).rejects.toMatchObject({ code: '23514' });
  });
});

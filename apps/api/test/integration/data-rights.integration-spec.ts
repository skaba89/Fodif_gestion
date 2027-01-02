/** Export, erasure and purge against a real PostgreSQL database: one company never receives another one's data. */
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser } from '../../src/auth/auth-user.interface';
import { CashFlowRepository } from '../../src/cash-flow/cash-flow.repository';
import { DataRightsRepository } from '../../src/data-rights/data-rights.repository';
import { DataRightsService } from '../../src/data-rights/data-rights.service';
import { DirectoryRepository } from '../../src/directory/directory.repository';
import { FieldVisitsRepository } from '../../src/field-visits/field-visits.repository';
import { SupportPlansRepository } from '../../src/support-plans/support-plans.repository';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEligibleDossier, seedUser, seedUserWithRoles } from './support/fixtures';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { purgeOrphanPhotos, readPolicy } = require('../../scripts/purge-orphan-photos.js') as {
  readPolicy(env: Record<string, string>, apply: boolean): { apply: boolean; days: number; reference: string };
  purgeOrphanPhotos(client: unknown, deleteObject: (key: string) => Promise<unknown>, policy: unknown): Promise<{ found: number; deleted: number }>;
};

describe('Data rights (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let service: DataRightsService;
  let cashFlow: CashFlowRepository;
  let visits: FieldVisitsRepository;
  let direction: string;
  let agent: string;
  let alpha: AuthenticatedUser & { visitId: string };
  let beta: AuthenticatedUser & { visitId: string };
  const sql = (text: string, values: unknown[] = []) => integrationDb.pool.query(text, values);

  /** A company with a row in every section; its name marks each text that belongs to it. */
  async function company(mark: string) {
    const { dossierId, entrepriseId } = await seedEligibleDossier(integrationDb.pool, {});
    const userId = (await seedUser(integrationDb.pool)).id;
    await sql('UPDATE entreprises SET raison_sociale = $2 WHERE id = $1', [entrepriseId, `${mark} SARL`]);
    await sql(`INSERT INTO entreprise_dirigeants (entreprise_id, nom, telephone, date_naissance) VALUES ($1, $2, '+224600000000', '1990-05-04')`, [entrepriseId, `${mark} dirigeant`]);
    await sql(`INSERT INTO dossier_documents (dossier_id, type_document, nom_fichier, storage_key) VALUES ($1, 'RCCM', $2, $3)`, [dossierId, `${mark}.pdf`, `secret/${mark}`]);
    const financingId = (await sql(`INSERT INTO financements (numero_financement, dossier_id, entreprise_id, montant_accorde, statut) VALUES ($1, $2, $3, 999999999999999.99, 'ACTIF') RETURNING id`,
      [`FIN-${mark}`, dossierId, entrepriseId])).rows[0].id as string;
    await sql(`INSERT INTO notifications (utilisateur_id, type, titre, message) VALUES ($1, 'INFO', $2, 'x')`, [userId, `${mark} message`]);
    await cashFlow.consent(entrepriseId, userId, 'KORA_FICTIF');
    const consent = await cashFlow.activeConsent(entrepriseId);
    await cashFlow.storeShared(entrepriseId, consent!.id, userId, { arreteAt: new Date().toISOString(), mois: [{ mois: '2026-11', soldeDebut: '0.10', encaissements: '0.20', decaissements: '0', soldeFin: '0.30', complet: true }] } as never);
    const plans = new SupportPlansRepository(integrationDb.db);
    await plans.openPlan(direction, { financementId: financingId, agentId: agent, objectif: `${mark} objectif` });
    const visitId = (await visits.plan(direction, { financementId: financingId, agentId: agent, datePrevue: '2026-06-10', objet: `${mark} visite` })).id;
    await visits.report(agent, visitId, { cle: randomUUID(), revision: 0, dateVisite: '2026-06-10', periode: '2026-05-31', consentement: true, nombreEmployes: 12, preuveEmploi: 'CONSTAT', commentaire: 'note interne' });
    return { sub: userId, email: 'pme@fodip.test', roles: ['PME'], permissions: [], entrepriseId, visitId };
  }

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    const config = new ConfigService({ NODE_ENV: 'test', JWT_SECRET: 'a-test-only-jwt-secret-at-least-32-chars-long' });
    service = new DataRightsService(new DataRightsRepository(integrationDb.db, config));
    cashFlow = new CashFlowRepository(integrationDb.db);
    visits = new FieldVisitsRepository(integrationDb.db);
  }, 120_000);
  afterAll(async () => integrationDb.stop());
  beforeEach(async () => {
    await integrationDb.reset();
    direction = (await seedUserWithRoles(integrationDb.pool, ['DIRECTION_FODIP'])).id;
    agent = (await seedUserWithRoles(integrationDb.pool, ['AGENT_FODIP'])).id;
    [alpha, beta] = [await company('ALPHA'), await company('BETA')];
    const directory = new DirectoryRepository(integrationDb.db);
    const profile = (mark: string) => ({ titre: `${mark} fiche`, description: `${mark} description`, maillon: 'PRODUCTION', contactEmail: `${mark.toLowerCase()}@exemple.test`, accord: true });
    await directory.saveProfile(alpha.sub, alpha.entrepriseId!, profile('ALPHA') as never);
    const need = await directory.addNeed(beta.sub, beta.entrepriseId!, { ...profile('BETA'), dateLimite: '2999-01-01' } as never);
    for (const row of (await sql('SELECT id, version FROM annuaire_publications')).rows) await directory.review(direction, row.id, { version: row.version, decision: 'PUBLIEE' });
    await directory.propose(alpha.sub, alpha.entrepriseId!, need.id);
  });

  it('gives a company all its sections, with exact amounts and nothing of another company', async () => {
    const result = await service.exportOwnData(alpha);
    expect(result).toMatchObject({
      dirigeants: [{ telephone: '+224600000000', dateNaissance: '1990-05-04' }],
      communications: { notifications: [{ titre: 'ALPHA message' }], whatsapp: null },
      documents: [{ nomFichier: 'ALPHA.pdf' }],
      financements: [{ numeroFinancement: 'FIN-ALPHA', montantAccorde: '999999999999999.99' }],
      tresorerie: { consentements: [{ source: 'KORA_FICTIF', retireAt: null }], mois: [{ mois: '2026-11', soldeFin: '0.30' }] },
      accompagnement: [{ objectif: 'ALPHA objectif', etapes: [] }],
      annuaire: { publications: [{ titre: 'ALPHA fiche', statut: 'PUBLIEE' }], relations: [{ sens: 'ENVOYEE', maPublication: 'ALPHA fiche', statut: 'PROPOSEE' }] },
      visites: [{ objet: 'ALPHA visite', rapports: [{ revision: 1, nombreEmployes: 12, nombrePhotos: 0 }] }],
    });
    const text = JSON.stringify(result);
    for (const absent of ['BETA', 'beta@', 'note interne', 'secret/', agent, direction]) expect(text).not.toContain(absent);
  });

  it('exports no shared total once the consent is withdrawn, but keeps both dates', async () => {
    await cashFlow.revoke(alpha.entrepriseId!, alpha.sub);
    const withdrawn = await service.exportOwnData(alpha) as unknown as { tresorerie: { consentements: { retireAt: Date | null }[]; mois: unknown[] } };
    expect(withdrawn.tresorerie.mois).toEqual([]);
    expect(withdrawn.tresorerie.consentements).toEqual([expect.objectContaining({ retireAt: expect.any(Date) })]);
    expect(await service.exportOwnData(beta)).toMatchObject({ tresorerie: { mois: [{ mois: '2026-11' }] } });
  });

  it('gives an account without a company only its own profile and messages', async () => {
    const result = await service.exportOwnData({ sub: agent, email: 'a@fodip.test', roles: ['AGENT_FODIP'], permissions: [] });
    expect(Object.keys(result).sort()).toEqual(['communications', 'generatedAt', 'limites', 'profile']);
  });

  it('erases the WhatsApp number with the account', async () => {
    const admin = (await seedUserWithRoles(integrationDb.pool, ['SUPER_ADMIN'])).id;
    await sql(`INSERT INTO whatsapp_preferences (utilisateur_id, telephone_e164) SELECT id, '+22462200000' || n FROM (VALUES ($1::uuid, 1), ($2::uuid, 2)) AS v(id, n)`, [alpha.sub, beta.sub]);
    await service.anonymizeUser(admin, alpha.sub);
    expect((await sql('SELECT utilisateur_id FROM whatsapp_preferences')).rows).toEqual([{ utilisateur_id: beta.sub }]);
  });

  describe('purge of photos without a report', () => {
    const ON = { RETENTION_PURGE_ENABLED: 'true', RETENTION_ORPHAN_PHOTO_DAYS: '30', RETENTION_DECISION_REF: 'DECISION-DE-TEST' };
    const keys = async () => (await sql('SELECT storage_key AS key FROM visite_photos ORDER BY storage_key')).rows.map(({ key }) => key);
    const run = async (policy: unknown, remove = jest.fn().mockResolvedValue(undefined)) => {
      const client = await integrationDb.pool.connect();
      try { return { result: await purgeOrphanPhotos(client, remove, policy), remove }; } finally { client.release(); }
    };
    beforeEach(async () => {
      const reported = (await sql('SELECT cle FROM visite_rapports WHERE visite_id = $1', [alpha.visitId])).rows[0].cle;
      for (const [key, cle, days] of [['evidence', reported, 400], ['old', randomUUID(), 31], ['recent', randomUUID(), 29]]) {
        await sql(`INSERT INTO visite_photos (visite_id, cle, numero, storage_key, checksum_sha256, transmis_par, created_at) VALUES ($1, $2, 1, $3, $4, $5, NOW() - MAKE_INTERVAL(days => $6))`,
          [alpha.visitId, cle, key, 'a'.repeat(64), agent, days]);
      }
    });

    it('deletes nothing by default, and refuses an incomplete setting', async () => {
      expect((await run(readPolicy({}, false))).result).toEqual({ found: 2, deleted: 0 });
      expect((await run(readPolicy(ON, false))).result).toEqual({ found: 1, deleted: 0 });
      for (const name of Object.keys(ON)) expect(() => readPolicy({ ...ON, [name]: '' }, true)).toThrow();
      expect(() => readPolicy({ ...ON, RETENTION_ORPHAN_PHOTO_DAYS: '0' }, true)).toThrow();
      expect(await keys()).toEqual(['evidence', 'old', 'recent']);
    });

    it('deletes only an expired photo without a report, and records the decision', async () => {
      const { result, remove } = await run(readPolicy(ON, true));
      expect(result).toEqual({ found: 1, deleted: 1 });
      expect(remove.mock.calls).toEqual([['old']]);
      expect(await keys()).toEqual(['evidence', 'recent']);
      expect((await sql(`SELECT new_values->>'decision' AS decision FROM audit_logs WHERE action = 'ORPHAN_PHOTO_PURGED'`)).rows).toEqual([{ decision: 'DECISION-DE-TEST' }]);
    });

    it('keeps the row when the file cannot be deleted', async () => {
      await expect(run(readPolicy(ON, true), jest.fn().mockRejectedValue(new Error('storage down')))).rejects.toThrow('storage down');
      expect(await keys()).toEqual(['evidence', 'old', 'recent']);
      expect((await sql(`SELECT 1 FROM audit_logs WHERE action = 'ORPHAN_PHOTO_PURGED'`)).rowCount).toBe(0);
    });
  });
});

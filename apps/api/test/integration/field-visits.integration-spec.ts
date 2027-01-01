/** Field visits against a real PostgreSQL database: resending, conflicts and validation. */
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { VisitReportDto } from '../../src/field-visits/dto/field-visit.dto';
import { FieldVisitsRepository } from '../../src/field-visits/field-visits.repository';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEligibleDossier, seedUserWithRoles } from './support/fixtures';

describe('Field visits (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let visits: FieldVisitsRepository;
  let agentId: string;
  let directionId: string;
  let financementId: string;
  let visitId: string;
  const sql = (text: string, values: unknown[] = []) => integrationDb.pool.query(text, values);
  const report = (values: Partial<VisitReportDto> = {}): VisitReportDto => ({
    cle: randomUUID(), revision: 0, dateVisite: '2026-06-10', periode: '2026-05-31', consentement: true, nombreEmployes: 12, emploisFemmes: 5, preuveEmploi: 'CONSTAT',
    chiffreAffaires: '999999999999999.99', preuveCa: 'DOCUMENT_VU', ...values,
  });
  const plan = () => visits.plan(directionId, { financementId, agentId, datePrevue: '2026-06-10', objet: 'Suivi annuel' });

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    visits = new FieldVisitsRepository(integrationDb.db);
  }, 120_000);
  afterAll(async () => integrationDb.stop());
  beforeEach(async () => {
    await integrationDb.reset();
    agentId = (await seedUserWithRoles(integrationDb.pool, ['AGENT_FODIP'])).id;
    directionId = (await seedUserWithRoles(integrationDb.pool, ['DIRECTION_FODIP'])).id;
    const seeded = await seedEligibleDossier(integrationDb.pool, {});
    financementId = (await sql(`INSERT INTO financements (numero_financement, dossier_id, entreprise_id, montant_accorde, statut)
      VALUES ('FIN-V1', $1, $2, 1000, 'ACTIF') RETURNING id`, [seeded.dossierId, seeded.entrepriseId])).rows[0].id;
    visitId = (await plan()).id;
  });

  it('plans only for an active agent, other than the planner', async () => {
    await expect(visits.plan(agentId, { financementId, agentId, datePrevue: '2026-06-10', objet: 'Suivi' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(visits.plan(agentId, { financementId, agentId: directionId, datePrevue: '2026-06-10', objet: 'Suivi' })).rejects.toBeInstanceOf(BadRequestException);
    expect((await visits.choices()).agents.map((agent) => agent.id)).toEqual([agentId]);
    expect(await visits.list({ page: 1, limite: 25 })).toMatchObject({ total: 1, pages: 1, visites: [{ id: visitId, statut: 'PLANIFIEE', rapport: null }] });
  });

  it('stores a report sent twice at the same time only once', async () => {
    const sent = report();
    expect(await Promise.all([visits.report(agentId, visitId, sent), visits.report(agentId, visitId, sent)])).toEqual([{ revision: 1 }, { revision: 1 }]);
    expect((await sql('SELECT COUNT(*)::INT AS total FROM visite_rapports')).rows[0].total).toBe(1);
    expect((await sql(`SELECT COUNT(*)::INT AS total FROM audit_logs WHERE action = 'FIELD_REPORT_SENT'`)).rows[0].total).toBe(1);
  });

  it('refuses an outdated report, then keeps both versions once the agent chose', async () => {
    await visits.report(agentId, visitId, report());
    await expect(visits.report(agentId, visitId, report({ nombreEmployes: 20 }))).rejects.toBeInstanceOf(ConflictException);
    expect(await visits.report(agentId, visitId, report({ nombreEmployes: 20, revision: 1 }))).toEqual({ revision: 2 });
    expect((await sql('SELECT nombre_employes AS n FROM visite_rapports ORDER BY revision')).rows).toEqual([{ n: 12 }, { n: 20 }]);
    expect(await visits.mine(agentId)).toMatchObject([{ revision: 2, rapport: { nombreEmployes: 20, chiffreAffaires: '999999999999999.99', periode: '2026-05-31' } }]);
    await expect(sql('UPDATE visite_rapports SET nombre_employes = 1')).rejects.toMatchObject({ code: '23514' });
  });

  it('hides a visit from another agent', async () => {
    const other = (await seedUserWithRoles(integrationDb.pool, ['AGENT_FODIP'])).id;
    expect(await visits.mine(other)).toEqual([]);
    await expect(visits.report(other, visitId, report())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates the impact record only on validation of the version that was read', async () => {
    await visits.report(agentId, visitId, report());
    expect((await sql('SELECT 1 FROM suivis_impact')).rowCount).toBe(0);
    await expect(visits.validate(agentId, visitId, 1)).rejects.toBeInstanceOf(ConflictException);
    await expect(visits.validate(directionId, visitId, 0)).rejects.toBeInstanceOf(ConflictException);
    const { impactId } = await visits.validate(directionId, visitId, 1);
    expect((await sql('SELECT id, nombre_employes, chiffre_affaires::TEXT AS ca FROM suivis_impact')).rows).toEqual([{ id: impactId, nombre_employes: 12, ca: '999999999999999.99' }]);
    await expect(visits.validate(directionId, visitId, 1)).rejects.toBeInstanceOf(ConflictException);
    await expect(visits.report(agentId, visitId, report({ revision: 1 }))).rejects.toBeInstanceOf(ConflictException);
    expect(await visits.mine(agentId)).toEqual([]);
  });

  it('never replaces an impact record of the same period', async () => {
    await visits.report(agentId, visitId, report());
    await visits.validate(directionId, visitId, 1);
    const second = (await plan()).id;
    await visits.report(agentId, second, report({ nombreEmployes: 99 }));
    await expect(visits.validate(directionId, second, 1)).rejects.toThrow('existe déjà');
    expect((await sql('SELECT nombre_employes AS n FROM suivis_impact')).rows).toEqual([{ n: 12 }]);
  });

  it('returns a report with a reason, then accepts the correction', async () => {
    await visits.report(agentId, visitId, report());
    await visits.close(directionId, visitId, 1, 'Période à revoir', 'A_CORRIGER');
    expect(await visits.mine(agentId)).toMatchObject([{ statut: 'A_CORRIGER', motif: 'Période à revoir' }]);
    await visits.report(agentId, visitId, report({ revision: 1, periode: '2026-04-30' }));
    await visits.close(directionId, visitId, 2, 'Entreprise fermée', 'ANNULEE');
    await expect(visits.report(agentId, visitId, report({ revision: 2 }))).rejects.toBeInstanceOf(ConflictException);
  });
});

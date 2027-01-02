/** Consent, withdrawal and isolation of monthly cash-flow totals, against a real PostgreSQL database. */
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { AgentApplicationsRepository } from '../../src/agent-applications/agent-applications.repository';
import { AgentApplicationsService } from '../../src/agent-applications/agent-applications.service';
import { AuthenticatedUser } from '../../src/auth/auth-user.interface';
import { CashFlowRepository } from '../../src/cash-flow/cash-flow.repository';
import { CashFlowService } from '../../src/cash-flow/cash-flow.service';
import { KoraConnector, syntheticKoraConnector } from '../../src/cash-flow/kora-connector';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEditableDossier, seedUser } from './support/fixtures';

describe('Cash-flow sharing (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let repository: CashFlowRepository;
  let service: CashFlowService;
  let applications: AgentApplicationsService;
  let agent: AuthenticatedUser;
  let alpha: AuthenticatedUser & { dossierId: string };
  let beta: AuthenticatedUser & { dossierId: string };
  const monthlyReport = jest.fn();
  const connector: KoraConnector = { source: 'KORA_FICTIF', monthlyReport };
  const MANUAL = { mois: '2026-11', soldeDebut: '100', encaissements: '50.25', decaissements: '200', soldeFin: '-49.75' };

  async function company() {
    const { entrepriseId, dossierId } = await seedEditableDossier(integrationDb.pool, { statut: 'SOUMIS' });
    return { sub: (await seedUser(integrationDb.pool)).id, email: 'pme@fodip.test', roles: ['PME'], permissions: [], entrepriseId, dossierId };
  }

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    repository = new CashFlowRepository(integrationDb.db);
    applications = new AgentApplicationsService(new AgentApplicationsRepository(integrationDb.db));
    service = new CashFlowService(repository, connector, applications);
  }, 120_000);
  afterAll(async () => integrationDb.stop());
  beforeEach(async () => {
    await integrationDb.reset();
    monthlyReport.mockReset().mockImplementation(syntheticKoraConnector.monthlyReport);
    [alpha, beta] = [await company(), await company()];
    agent = { sub: (await seedUser(integrationDb.pool)).id, email: 'agent@fodip.test', roles: ['AGENT_FODIP'], permissions: [] };
  });

  it('reads nothing without consent, and only the consenting company afterwards', async () => {
    await expect(service.synchronise(alpha)).rejects.toBeInstanceOf(ConflictException);
    expect(monthlyReport).not.toHaveBeenCalled();
    await Promise.all([service.consent(alpha), service.consent(alpha)]);
    expect((await service.synchronise(alpha)).mois).toHaveLength(6);
    await service.synchronise(alpha);
    expect((await service.own(alpha)).mois).toHaveLength(6);
    expect((await service.own(beta)).mois).toEqual([]);
    expect((await service.forApplication(agent, alpha.dossierId)).mois).toHaveLength(6);
    expect((await service.forApplication(agent, beta.dossierId)).mois).toEqual([]);
    expect((await integrationDb.pool.query('SELECT COUNT(*)::INT AS total FROM tresorerie_consentements')).rows[0].total).toBe(1);
  });

  it('deletes the shared months on withdrawal, keeps the manual ones and the proof without amounts', async () => {
    await service.consent(alpha);
    await service.synchronise(alpha);
    await service.enterManually(alpha, MANUAL);
    const view = await service.revoke(alpha);
    expect(view.consentement).toBeNull();
    expect(view.mois).toMatchObject([{ mois: '2026-11', source: 'MANUEL', soldeFin: '-49.75' }]);
    await expect(service.synchronise(alpha)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.revoke(alpha)).rejects.toBeInstanceOf(ConflictException);
    const audit = await integrationDb.pool.query(`SELECT action, new_values FROM audit_logs WHERE entity_type = 'TRESORERIE' ORDER BY created_at, action`);
    expect(audit.rows.map((row) => row.action)).toEqual(['CASHFLOW_CONSENT_GIVEN', 'CASHFLOW_SHARED_READ', 'CASHFLOW_MANUAL_ENTRY', 'CASHFLOW_CONSENT_REVOKED']);
    // Exact content, so that no figure can slip in under another name.
    expect(audit.rows.map((row) => Object.keys(row.new_values).sort())).toEqual([['source', 'versionTexte'], ['mois'], ['mois'], ['moisSupprimes']]);
    expect(audit.rows.slice(1).map((row) => Object.values(row.new_values))).toEqual([[6], ['2026-11'], [6]]);
  });

  it('writes nothing when the consent is withdrawn while the source is answering', async () => {
    await service.consent(alpha);
    monthlyReport.mockImplementationOnce(async (id: string, now: Date) => {
      await repository.revoke(alpha.entrepriseId!, alpha.sub);
      return syntheticKoraConnector.monthlyReport(id, now);
    });
    await expect(service.synchronise(alpha)).rejects.toBeInstanceOf(ConflictException);
    expect((await service.own(alpha)).mois).toEqual([]);
  });

  it('does not use a new consent for an answer requested under the withdrawn one', async () => {
    await service.consent(alpha);
    monthlyReport.mockImplementationOnce(async (id: string, now: Date) => {
      await service.revoke(alpha);
      await service.consent(alpha);
      return syntheticKoraConnector.monthlyReport(id, now);
    });
    await expect(service.synchronise(alpha)).rejects.toBeInstanceOf(ConflictException);
    expect(await service.own(alpha)).toMatchObject({ mois: [], consentement: { derniereLectureAt: null } });
  });

  it('leaves no shared month behind, whichever of a reading and a withdrawal commits first', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await service.consent(alpha);
      const [, withdrawal] = await Promise.allSettled([service.synchronise(alpha), service.revoke(alpha)]);
      expect(withdrawal.status).toBe('fulfilled');
      expect((await service.own(alpha)).mois).toEqual([]);
    }
  });

  it('keeps one row per month when answers are replayed, and never goes back to an older answer', async () => {
    await service.consent(alpha);
    const now = new Date();
    const recent = await syntheticKoraConnector.monthlyReport(alpha.entrepriseId!, now) as { mois: object[] };
    const older = { ...recent, arreteAt: new Date(now.getTime() - 60_000).toISOString(), mois: [{ ...recent.mois[5], soldeDebut: '0', encaissements: '1', decaissements: '0', soldeFin: '1' }] };
    monthlyReport.mockResolvedValue(recent);
    await Promise.all([service.synchronise(alpha), service.synchronise(alpha)]);
    const before = (await service.own(alpha)).mois;
    expect(before).toHaveLength(6);
    monthlyReport.mockResolvedValue(older);
    expect((await service.synchronise(alpha)).mois).toEqual(before);
  });

  it('keeps the previous months when the source fails or answers for another company', async () => {
    await service.consent(alpha);
    const before = (await service.synchronise(alpha)).mois;
    monthlyReport.mockRejectedValueOnce(new Error('network'));
    await expect(service.synchronise(alpha)).rejects.toBeInstanceOf(ServiceUnavailableException);
    monthlyReport.mockImplementationOnce((_id: string, now: Date) => syntheticKoraConnector.monthlyReport(beta.entrepriseId!, now));
    await expect(service.synchronise(alpha)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await service.own(alpha)).mois).toEqual(before);
  });

  it('works by hand without Kora, and the database refuses unbalanced or unconsented months', async () => {
    const manualOnly = new CashFlowService(repository, null, applications);
    await expect(manualOnly.consent(alpha)).rejects.toBeInstanceOf(ConflictException);
    await expect(manualOnly.enterManually(alpha, { ...MANUAL, soldeFin: '-49.74' })).rejects.toBeInstanceOf(BadRequestException);
    expect(await manualOnly.enterManually(alpha, MANUAL)).toMatchObject({ partageDisponible: false, mois: [{ soldeFin: '-49.75' }] });
    await expect(integrationDb.pool.query('UPDATE tresorerie_mois SET solde_fin = 0')).rejects.toMatchObject({ code: '23514' });
    await expect(integrationDb.pool.query(`UPDATE tresorerie_mois SET source = 'KORA_FICTIF'`)).rejects.toMatchObject({ code: '23514' });
  });

  it('hides a draft and an application assigned to someone else from the agent', async () => {
    const draft = await seedEditableDossier(integrationDb.pool);
    await expect(service.forApplication(agent, draft.dossierId)).rejects.toBeInstanceOf(ForbiddenException);
    await integrationDb.pool.query('UPDATE dossiers_financement SET agent_responsable_id = $2 WHERE id = $1', [alpha.dossierId, (await seedUser(integrationDb.pool)).id]);
    await expect(service.forApplication(agent, alpha.dossierId)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

/** Connector failures and HTTP boundary of the monthly cash flow. Synthetic connector only. */
import { ConflictException, ForbiddenException, INestApplication, Logger, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NextFunction } from 'express';
import request from 'supertest';
import { AuthenticatedUser } from '../src/auth/auth-user.interface';
import { CashFlowController } from '../src/cash-flow/cash-flow.controller';
import { CashFlowService } from '../src/cash-flow/cash-flow.service';
import { KoraConnector, syntheticKoraConnector } from '../src/cash-flow/kora-connector';
import { AuthorizationGuard } from '../src/common/guards/authorization.guard';

const DOSSIER = '11111111-1111-4111-8111-111111111111';
const pme: AuthenticatedUser = { sub: 'user', email: 'pme@fodip.test', roles: ['PME'], permissions: ['cashflow.own.manage'], entrepriseId: 'e1' };
const agent: AuthenticatedUser = { sub: 'agent', email: 'agent@fodip.test', roles: ['AGENT_FODIP'], permissions: ['cashflow.read'] };

const repository = { activeConsent: jest.fn(), months: jest.fn(), consent: jest.fn(), revoke: jest.fn(), storeShared: jest.fn(), storeManual: jest.fn() };
const monthlyReport = jest.fn();
const connector: KoraConnector = { source: 'KORA_FICTIF', monthlyReport };
const applications = { get: jest.fn() };
const service = new CashFlowService(repository as never, connector, applications as never);
let warn: jest.SpyInstance;

beforeEach(() => {
  jest.resetAllMocks();
  warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  repository.activeConsent.mockResolvedValue({ id: 'c1', source: 'KORA_FICTIF' });
  repository.months.mockResolvedValue([]);
  repository.storeShared.mockResolvedValue(true);
});
afterEach(() => warn.mockRestore());

describe('Cash-flow connector failures', () => {
  // The interface has one failure: a rejection. An expired token is therefore an outage, and its text stays inside.
  it.each([
    ['an expired token', () => Promise.reject(new Error('401 token expired: Bearer secret-token'))],
    ['an outage', () => Promise.reject(new Error('ECONNREFUSED 10.0.0.1'))],
    ['a connector that throws at once', () => { throw new Error('secret-token missing'); }],
  ])('stores nothing and tells nothing internal after %s', async (_label, answer) => {
    monthlyReport.mockImplementation(answer);
    const error: unknown = await service.synchronise(pme).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as Error).message).toBe('Kora Finance ne répond pas. Vos données précédentes sont conservées.');
    expect(warn.mock.calls).toEqual([['cash_flow_read outcome=UNAVAILABLE']]);
    expect(monthlyReport).toHaveBeenCalledTimes(1);
    expect(repository.storeShared).not.toHaveBeenCalled();
  });

  it.each([null, undefined, '', 'Service Unavailable', [], {}])('treats %p as an invalid answer, not as an empty one', async (answer) => {
    monthlyReport.mockResolvedValue(answer);
    await expect(service.synchronise(pme)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(warn.mock.calls).toEqual([['cash_flow_read outcome=INVALID']]);
    expect(repository.storeShared).not.toHaveBeenCalled();
  });

  it.each(['answer', 'failure'])('gives up after ten seconds and ignores a late %s', async (late) => {
    jest.useFakeTimers();
    try {
      let settle = () => {};
      monthlyReport.mockImplementation((id: string, now: Date) => new Promise((resolve, reject) => {
        settle = () => (late === 'answer' ? resolve(syntheticKoraConnector.monthlyReport(id, now)) : reject(new Error('late')));
      }));
      let outcome: unknown = 'pending';
      const reading = service.synchronise(pme).catch((error: unknown) => { outcome = error; });
      await jest.advanceTimersByTimeAsync(9_999);
      expect(outcome).toBe('pending');
      await jest.advanceTimersByTimeAsync(1);
      await reading;
      expect(outcome).toBeInstanceOf(ServiceUnavailableException);
      settle();
      await jest.advanceTimersByTimeAsync(0);
      expect(repository.storeShared).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    } finally { jest.useRealTimers(); }
  });

  it('never calls the source without a consent for this very source, nor for an account without a company', async () => {
    repository.activeConsent.mockResolvedValue({ id: 'c1', source: 'AUTRE' });
    await expect(service.synchronise(pme)).rejects.toBeInstanceOf(ConflictException);
    await expect(new CashFlowService(repository as never, null, applications as never).synchronise(pme)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.synchronise({ ...pme, entrepriseId: undefined })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.own({ ...pme, entrepriseId: undefined })).rejects.toBeInstanceOf(ForbiddenException);
    expect(monthlyReport).not.toHaveBeenCalled();
  });
});

describe('Cash-flow HTTP boundary', () => {
  let app: INestApplication;
  let user: AuthenticatedUser;
  const MONTH = { mois: '2026-11', soldeDebut: '100', encaissements: '50.25', decaissements: '200', soldeFin: '-49.75' };

  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [CashFlowController], providers: [AuthorizationGuard, { provide: CashFlowService, useValue: service }] }).compile();
    app = module.createNestApplication();
    app.use((incoming: { user?: AuthenticatedUser }, _response: unknown, next: NextFunction) => { incoming.user = user; next(); });
    app.useGlobalGuards(module.get(AuthorizationGuard));
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });
  afterAll(async () => app.close());

  it('keeps a company on its own months and out of the agent route', async () => {
    user = pme;
    await request(app.getHttpServer()).get('/cash-flow/me?entrepriseId=e2').expect(200);
    expect(repository.months.mock.calls).toEqual([['e1']]);
    await request(app.getHttpServer()).get(`/cash-flow/applications/${DOSSIER}`).expect(403);
    expect(applications.get).not.toHaveBeenCalled();
  });

  it('gives an agent the application route only, and nothing outside their workload', async () => {
    user = agent;
    await request(app.getHttpServer()).get('/cash-flow/me').expect(403);
    await request(app.getHttpServer()).post('/cash-flow/me/synchronise').expect(403);
    applications.get.mockRejectedValueOnce(new ForbiddenException());
    await request(app.getHttpServer()).get(`/cash-flow/applications/${DOSSIER}`).expect(403);
    expect(repository.months).not.toHaveBeenCalled();
    applications.get.mockResolvedValueOnce({ entrepriseId: 'e2' });
    await request(app.getHttpServer()).get(`/cash-flow/applications/${DOSSIER}`).expect(200);
    expect(repository.months.mock.calls).toEqual([['e2']]);
  });

  it.each([
    ['a JSON number', { encaissements: 50.25 }], ['another company', { entrepriseId: 'e2' }], ['a currency', { devise: 'EUR' }],
    ['a claimed source', { source: 'KORA_FICTIF' }], ['a thousands separator', { soldeDebut: '1 000' }],
  ])('refuses a manual month with %s', async (_label, values) => {
    user = pme;
    await request(app.getHttpServer()).post('/cash-flow/me/months').send(MONTH).expect(201);
    repository.storeManual.mockClear();
    await request(app.getHttpServer()).post('/cash-flow/me/months').send({ ...MONTH, ...values }).expect(400);
    expect(repository.storeManual).not.toHaveBeenCalled();
  });
});

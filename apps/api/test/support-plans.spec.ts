import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SupportPlansController } from '../src/support-plans/support-plans.controller';
import { SupportPlansRepository } from '../src/support-plans/support-plans.repository';
import { progressPct } from '../src/support-plans/support-progress';

const ID = '11111111-1111-4111-8111-111111111111';

describe('Support progress', () => {
  it.each([
    ['0', '6', '3', '50.00'], ['10', '4', '7', '50.00'], ['0', '3', '1', '33.33'], ['0', '3', '-1', '-33.33'], ['10', '4', '13', '-50.00'],
    ['100', '200', '250', '150.00'], ['0', '6', '0', '0.00'], ['0', '999999999999999.99', '999999999999999.99', '100.00'],
  ])('from %s to %s, measured %s: %s %%', (start, target, measured, expected) => {
    expect(progressPct(start, target, measured)).toBe(expected);
  });

  it('gives no figure before a measure', () => {
    expect(progressPct('0', '6', null)).toBeNull();
  });
});

describe('SupportPlansController', () => {
  const repository = {
    plans: jest.fn().mockResolvedValue([]), trainings: jest.fn().mockResolvedValue([]), choices: jest.fn(), openPlan: jest.fn(), closePlan: jest.fn(), addTraining: jest.fn(),
    setTrainingState: jest.fn(), addStep: jest.fn(), recordAttendance: jest.fn(), recordMeasure: jest.fn(), confirm: jest.fn(), auditExport: jest.fn(),
    summary: jest.fn().mockResolvedValue([{ formation: '=Gestion', prevues: 1, suivies: 2, absences: 0, confirmees: 1, heures: 24, mesurees: 2, atteintes: 1 }]),
  };
  const controller = new SupportPlansController(repository as unknown as SupportPlansRepository);
  const as = (entrepriseId: string | null = null) => ({ user: { sub: 'user', entrepriseId } }) as never;
  beforeEach(() => jest.clearAllMocks());

  it('limits each reader to their own plans', async () => {
    await controller.assigned(as());
    expect(repository.plans).toHaveBeenLastCalledWith({ agentId: 'user' });
    expect(repository.trainings).toHaveBeenLastCalledWith(true);
    void controller.own(as('mine'));
    expect(repository.plans).toHaveBeenLastCalledWith({ entrepriseId: 'mine' });
    expect(() => controller.own(as())).toThrow(ForbiddenException);
    void controller.confirm(as('mine'), ID);
    expect(repository.confirm).toHaveBeenCalledWith('user', 'mine', ID);
    const reader = (role: string) => ({ user: { sub: 'user', roles: [role] } }) as never;
    repository.plans.mockClear();
    await expect(controller.overview(reader('ANALYSTE'))).resolves.toMatchObject({ plans: [], choix: null });
    expect(repository.plans).not.toHaveBeenCalled();
    await controller.overview(reader('DIRECTION_FODIP'));
    expect(repository.plans).toHaveBeenLastCalledWith({});
  });

  it('refuses a future session, hours without attendance and a goal that changes nothing', () => {
    const step = { formationId: ID, datePrevue: '2026-06-01', indicateur: 'Mois suivis', valeurDepart: '1', valeurCible: '1.00' };
    expect(() => controller.attendance(as(), ID, { present: true, dateSeance: '2999-01-01', heures: 2 })).toThrow(BadRequestException);
    expect(() => controller.attendance(as(), ID, { present: false, dateSeance: '2026-01-01', heures: 2 })).toThrow(BadRequestException);
    expect(() => controller.attendance(as(), ID, { present: true, dateSeance: '2026-01-01' })).toThrow(BadRequestException);
    expect(() => controller.measure(as(), ID, { valeur: '1', dateMesure: '2999-01-01', preuve: 'CONSTAT' })).toThrow(BadRequestException);
    expect(() => controller.addStep(as(), ID, step)).toThrow('différente');
    void controller.attendance(as(), ID, { present: false, dateSeance: '2026-01-01' });
    void controller.measure(as(), ID, { valeur: '1', dateMesure: '2026-01-01', preuve: 'CONSTAT' });
    void controller.addStep(as(), ID, { ...step, valeurCible: '2' });
    for (const write of [repository.recordAttendance, repository.recordMeasure, repository.addStep]) expect(write).toHaveBeenCalledTimes(1);
  });

  it('records Direction actions in the name of the session, and exports totals only', async () => {
    void controller.open(as(), { financementId: ID, agentId: ID, objectif: 'Suivi' });
    void controller.addTraining(as(), { titre: 'Gestion', objectif: 'Tenir', dureeHeures: 2, format: 'MIXTE' });
    void controller.setState(as(), ID, { actif: false });
    void controller.close(as(), ID, { bilan: 'Fait' });
    expect(repository.openPlan.mock.calls[0][0]).toBe('user');
    expect(repository.addTraining.mock.calls[0][0]).toBe('user');
    expect(repository.setTrainingState).toHaveBeenCalledWith('user', ID, false);
    expect(repository.closePlan).toHaveBeenCalledWith('user', ID, 'Fait');
    const file = await controller.export(as(), { set: jest.fn() } as never);
    expect((file.getStream().read() as Buffer).toString()).toContain("'=Gestion;1;2;0;1;24;2;1\r\n");
    expect(repository.auditExport).toHaveBeenCalledWith('user', 1);
  });
});

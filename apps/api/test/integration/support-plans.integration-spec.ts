/** Support plans against a real PostgreSQL database: scope, single entries and no effect on money. */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { SupportPlansRepository } from '../../src/support-plans/support-plans.repository';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEligibleDossier, seedUserWithRoles } from './support/fixtures';

describe('Support plans (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  let support: SupportPlansRepository;
  let direction: string;
  let agent: string;
  let member: string;
  let company: string;
  let dossier: string;
  let financing: string;
  let training: string;
  let plan: string;
  const sql = (text: string, values: unknown[] = []) => integrationDb.pool.query(text, values);
  const user = async (role: string) => (await seedUserWithRoles(integrationDb.pool, [role])).id;
  const addStep = async () => (await support.addStep(agent, plan, { formationId: training, datePrevue: '2026-05-01', indicateur: 'Mois suivis', valeurDepart: '0', valeurCible: '6' })).id;

  beforeAll(async () => {
    integrationDb = await startIntegrationDatabase();
    support = new SupportPlansRepository(integrationDb.db);
  }, 120_000);
  afterAll(async () => integrationDb.stop());
  beforeEach(async () => {
    await integrationDb.reset();
    [direction, agent, member] = [await user('DIRECTION_FODIP'), await user('AGENT_FODIP'), await user('PME')];
    const seeded = await seedEligibleDossier(integrationDb.pool, {});
    [company, dossier] = [seeded.entrepriseId, seeded.dossierId];
    financing = (await sql(`INSERT INTO financements (numero_financement, dossier_id, entreprise_id, montant_accorde, statut) VALUES ('FIN-S1', $1, $2, 1000, 'ACTIF') RETURNING id`, [dossier, company])).rows[0].id;
    training = (await support.addTraining(direction, { titre: 'Trésorerie', objectif: 'Tenir un plan', dureeHeures: 12, format: 'MIXTE' })).id;
    plan = (await support.openPlan(direction, { financementId: financing, agentId: agent, objectif: 'Suivi' })).id;
  });

  it('keeps one open plan per financing, followed by a real agent', async () => {
    await expect(support.openPlan(direction, { financementId: financing, agentId: agent, objectif: 'Autre' })).rejects.toBeInstanceOf(ConflictException);
    await expect(support.openPlan(agent, { financementId: financing, agentId: agent, objectif: 'Autre' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(support.openPlan(direction, { financementId: financing, agentId: member, objectif: 'Autre' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(support.addTraining(direction, { titre: 'Trésorerie', objectif: 'Double', dureeHeures: 1, format: 'MIXTE' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('follows a training from its plan to its measured result', async () => {
    const step = await addStep();
    await expect(support.recordMeasure(agent, step, { valeur: '3', dateMesure: '2026-06-01', preuve: 'CONSTAT' })).rejects.toBeInstanceOf(ConflictException);
    await expect(support.confirm(member, company, step)).rejects.toBeInstanceOf(NotFoundException);
    await support.recordAttendance(agent, step, { present: true, dateSeance: '2026-05-02', heures: 12 });
    await expect(support.recordAttendance(agent, step, { present: false, dateSeance: '2026-05-02' })).rejects.toBeInstanceOf(ConflictException);
    await expect(support.recordMeasure(agent, step, { valeur: '3', dateMesure: '2026-05-01', preuve: 'CONSTAT' })).rejects.toBeInstanceOf(ConflictException);
    await support.recordMeasure(agent, step, { valeur: '3', dateMesure: '2026-06-01', preuve: 'CONSTAT' });
    await expect(support.confirm(member, dossier, step)).rejects.toBeInstanceOf(NotFoundException);
    await support.confirm(member, company, step);
    await expect(support.confirm(member, company, step)).rejects.toBeInstanceOf(NotFoundException);
    expect(await support.plans({ entrepriseId: company })).toMatchObject([{ id: plan, etapes: [{ id: step, statut: 'SUIVIE', confirmee: true, heuresSuivies: 12, valeurMesuree: '3.00', progressionPct: '50.00' }] }]);
    expect(await support.summary()).toEqual([{ formation: 'Trésorerie', prevues: 0, suivies: 1, absences: 0, confirmees: 1, heures: 12, mesurees: 1, atteintes: 0 }]);
  });

  it('closes the plan to its agent and to other agents', async () => {
    const other = await user('AGENT_FODIP');
    const step = await addStep();
    expect(await support.plans({ agentId: other })).toEqual([]);
    expect(await support.plans({ entrepriseId: dossier })).toEqual([]);
    await expect(support.recordAttendance(other, step, { present: false, dateSeance: '2026-05-02' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(support.closePlan(agent, plan, 'Fait')).rejects.toBeInstanceOf(ConflictException);
    await support.closePlan(direction, plan, 'Fait');
    await expect(addStep()).rejects.toBeInstanceOf(NotFoundException);
    await expect(support.recordAttendance(agent, step, { present: false, dateSeance: '2026-05-02' })).rejects.toBeInstanceOf(NotFoundException);
    await support.openPlan(direction, { financementId: financing, agentId: other, objectif: 'Suite' });
  });

  it('offers no withdrawn training, and never touches the application or the financing', async () => {
    const state = async () => (await sql('SELECT to_jsonb(dossier) AS dossier, to_jsonb(financement) AS financement FROM dossiers_financement dossier JOIN financements financement ON financement.dossier_id = dossier.id WHERE dossier.id = $1', [dossier])).rows;
    const before = await state();
    const step = await addStep();
    await support.recordAttendance(agent, step, { present: false, dateSeance: '2026-05-02' });
    await support.setTrainingState(direction, training, false);
    await expect(addStep()).rejects.toBeInstanceOf(NotFoundException);
    expect(await support.trainings(true)).toEqual([]);
    expect(await state()).toEqual(before);
  });
});

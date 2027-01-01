import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient, QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { AttendanceDto, MeasureDto, OpenPlanDto, StepDto, TrainingDto } from './dto/support-plan.dto';
import { progressPct } from './support-progress';

interface Step { id: string; valeurDepart: string; valeurCible: string; valeurMesuree: string | null }
interface PlanRow extends QueryResultRow { id: string; etapes: Step[] }
export interface PlanScope { agentId?: string; entrepriseId?: string }

const IS_AGENT = `EXISTS (SELECT 1 FROM utilisateur_roles lien JOIN roles role ON role.id = lien.role_id WHERE lien.utilisateur_id = utilisateur.id AND role.code = 'AGENT_FODIP')`;

@Injectable()
export class SupportPlansRepository {
  constructor(private readonly db: DatabaseService) {}

  async trainings(activeOnly: boolean) {
    return (await this.db.query(`SELECT id, titre, objectif, duree_heures AS "dureeHeures", format, actif FROM formations WHERE actif OR NOT $1 ORDER BY titre`, [activeOnly])).rows;
  }

  async plans(scope: PlanScope) {
    const rows = (await this.db.query<PlanRow>(
      `SELECT plan.id, plan.objectif, plan.statut, plan.bilan, financement.numero_financement AS "numeroFinancement", entreprise.raison_sociale AS "raisonSociale",
         CONCAT_WS(' ', agent.prenom, agent.nom) AS agent,
         COALESCE((SELECT JSONB_AGG(JSONB_BUILD_OBJECT('id', etape.id, 'formation', formation.titre, 'datePrevue', TO_CHAR(etape.date_prevue, 'YYYY-MM-DD'), 'indicateur', etape.indicateur,
             'valeurDepart', etape.valeur_depart::TEXT, 'valeurCible', etape.valeur_cible::TEXT, 'statut', etape.statut, 'dateSeance', TO_CHAR(etape.date_seance, 'YYYY-MM-DD'),
             'heuresSuivies', etape.heures_suivies, 'confirmee', etape.confirmee_par IS NOT NULL, 'valeurMesuree', etape.valeur_mesuree::TEXT,
             'dateMesure', TO_CHAR(etape.date_mesure, 'YYYY-MM-DD'), 'preuve', etape.preuve) ORDER BY etape.date_prevue, etape.id)
           FROM accompagnement_etapes etape JOIN formations formation ON formation.id = etape.formation_id WHERE etape.plan_id = plan.id), '[]'::JSONB) AS etapes
       FROM accompagnement_plans plan JOIN financements financement ON financement.id = plan.financement_id
       JOIN entreprises entreprise ON entreprise.id = financement.entreprise_id JOIN utilisateurs agent ON agent.id = plan.agent_id
       WHERE ($1::uuid IS NULL OR plan.agent_id = $1) AND ($2::uuid IS NULL OR financement.entreprise_id = $2)
       ORDER BY plan.statut DESC, plan.created_at DESC, plan.id`, [scope.agentId ?? null, scope.entrepriseId ?? null])).rows;
    return rows.map((plan) => ({ ...plan, etapes: plan.etapes.map((step) => ({ ...step, progressionPct: progressPct(step.valeurDepart, step.valeurCible, step.valeurMesuree) })) }));
  }

  async choices() {
    const [financings, agents] = await Promise.all([
      this.db.query(`SELECT financement.id, financement.numero_financement || ' · ' || entreprise.raison_sociale AS nom FROM financements financement
        JOIN entreprises entreprise ON entreprise.id = financement.entreprise_id WHERE financement.statut = 'ACTIF' ORDER BY nom`),
      this.db.query(`SELECT utilisateur.id, CONCAT_WS(' ', utilisateur.prenom, utilisateur.nom) AS nom FROM utilisateurs utilisateur WHERE utilisateur.actif AND ${IS_AGENT} ORDER BY nom`),
    ]);
    return { financements: financings.rows, agents: agents.rows };
  }

  addTraining(userId: string, dto: TrainingDto): Promise<{ id: string }> {
    return this.write(userId, 'TRAINING_CREATED', dto, async (client) => {
      const row = (await client.query<{ id: string }>(
        'INSERT INTO formations (titre, objectif, duree_heures, format, created_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (titre) DO NOTHING RETURNING id',
        [dto.titre.trim(), dto.objectif.trim(), dto.dureeHeures, dto.format, userId])).rows[0];
      if (!row) throw new ConflictException('Une formation porte déjà ce titre');
      return row;
    });
  }

  setTrainingState(userId: string, id: string, actif: boolean) {
    return this.write(userId, 'TRAINING_STATE_CHANGED', { actif }, async (client) =>
      found((await client.query<{ id: string }>('UPDATE formations SET actif = $2 WHERE id = $1 RETURNING id', [id, actif])).rows[0], 'Formation introuvable'));
  }

  openPlan(userId: string, dto: OpenPlanDto): Promise<{ id: string }> {
    return this.write(userId, 'SUPPORT_PLAN_OPENED', dto, async (client) => {
      const allowed = (await client.query(
        `SELECT 1 FROM financements financement, utilisateurs utilisateur WHERE financement.id = $1 AND financement.statut = 'ACTIF' AND utilisateur.id = $2 AND utilisateur.id <> $3 AND utilisateur.actif AND ${IS_AGENT}`,
        [dto.financementId, dto.agentId, userId])).rowCount;
      if (!allowed) throw new BadRequestException('Choisissez un financement actif et un agent actif, autre que vous-même');
      const row = (await client.query<{ id: string }>(
        `INSERT INTO accompagnement_plans (financement_id, agent_id, objectif, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT (financement_id) WHERE statut = 'OUVERT' DO NOTHING RETURNING id`,
        [dto.financementId, dto.agentId, dto.objectif.trim(), userId])).rows[0];
      if (!row) throw new ConflictException('Ce financement a déjà un plan ouvert');
      return row;
    });
  }

  closePlan(userId: string, planId: string, bilan: string) {
    return this.write(userId, 'SUPPORT_PLAN_CLOSED', { bilan }, async (client) => {
      const row = (await client.query<{ id: string }>(
        `UPDATE accompagnement_plans SET statut = 'CLOS', bilan = $2, clos_par = $3, clos_at = NOW() WHERE id = $1 AND statut = 'OUVERT' AND agent_id <> $3 RETURNING id`, [planId, bilan.trim(), userId])).rows[0];
      if (!row) throw new ConflictException('Ce plan est déjà clos ou ne peut pas être clos par son agent');
      return row;
    });
  }

  addStep(agentId: string, planId: string, dto: StepDto): Promise<{ id: string }> {
    return this.write(agentId, 'SUPPORT_STEP_PLANNED', { planId, ...dto }, async (client) => {
      await this.lockPlan(client, agentId, planId);
      return found((await client.query<{ id: string }>(
        `INSERT INTO accompagnement_etapes (plan_id, formation_id, date_prevue, indicateur, valeur_depart, valeur_cible)
         SELECT $1, id, $3, $4, $5, $6 FROM formations WHERE id = $2 AND actif RETURNING id`,
        [planId, dto.formationId, dto.datePrevue, dto.indicateur.trim(), dto.valeurDepart, dto.valeurCible])).rows[0], 'Formation introuvable ou retirée du catalogue');
    });
  }

  recordAttendance(agentId: string, stepId: string, dto: AttendanceDto) {
    return this.write(agentId, 'SUPPORT_ATTENDANCE_RECORDED', dto, async (client) => {
      await this.lockPlanOfStep(client, agentId, stepId);
      const row = (await client.query<{ id: string }>(
        `UPDATE accompagnement_etapes SET statut = $2, date_seance = $3, heures_suivies = $4, saisie_par = $5 WHERE id = $1 AND statut = 'PREVUE' RETURNING id`,
        [stepId, dto.present ? 'SUIVIE' : 'ABSENTE', dto.dateSeance, dto.present ? dto.heures : null, agentId])).rows[0];
      if (!row) throw new ConflictException('La participation est déjà enregistrée');
      return row;
    });
  }

  recordMeasure(agentId: string, stepId: string, dto: MeasureDto) {
    return this.write(agentId, 'SUPPORT_RESULT_MEASURED', dto, async (client) => {
      await this.lockPlanOfStep(client, agentId, stepId);
      const row = (await client.query<{ id: string }>(
        `UPDATE accompagnement_etapes SET valeur_mesuree = $2, date_mesure = $3, preuve = $4
         WHERE id = $1 AND statut = 'SUIVIE' AND valeur_mesuree IS NULL AND date_seance <= $3::date RETURNING id`, [stepId, dto.valeur, dto.dateMesure, dto.preuve])).rows[0];
      if (!row) throw new ConflictException('La mesure demande une formation suivie, une date après la séance, et ne se fait qu’une fois');
      return row;
    });
  }

  confirm(userId: string, entrepriseId: string, stepId: string) {
    return this.write(userId, 'SUPPORT_ATTENDANCE_CONFIRMED', {}, async (client) => {
      const row = (await client.query<{ id: string }>(
        `UPDATE accompagnement_etapes etape SET confirmee_par = $3, confirmee_at = NOW() FROM accompagnement_plans plan JOIN financements financement ON financement.id = plan.financement_id
         WHERE etape.id = $1 AND plan.id = etape.plan_id AND financement.entreprise_id = $2 AND etape.statut = 'SUIVIE' AND etape.confirmee_par IS NULL AND etape.saisie_par <> $3 RETURNING etape.id`,
        [stepId, entrepriseId, userId])).rows[0];
      return found(row, 'Participation introuvable ou déjà confirmée');
    });
  }

  /** Totals by training, without any company. */
  async summary() {
    return (await this.db.query<QueryResultRow & { formation: string; prevues: number; suivies: number; absences: number; confirmees: number; heures: number; mesurees: number; atteintes: number }>(
      `SELECT formation.titre AS formation, COUNT(*) FILTER (WHERE etape.statut = 'PREVUE')::INT AS prevues, COUNT(*) FILTER (WHERE etape.statut = 'SUIVIE')::INT AS suivies,
         COUNT(*) FILTER (WHERE etape.statut = 'ABSENTE')::INT AS absences, COUNT(etape.confirmee_par)::INT AS confirmees, COALESCE(SUM(etape.heures_suivies), 0)::INT AS heures,
         COUNT(etape.valeur_mesuree)::INT AS mesurees,
         COUNT(*) FILTER (WHERE (etape.valeur_cible > etape.valeur_depart AND etape.valeur_mesuree >= etape.valeur_cible) OR (etape.valeur_cible < etape.valeur_depart AND etape.valeur_mesuree <= etape.valeur_cible))::INT AS atteintes
       FROM accompagnement_etapes etape JOIN formations formation ON formation.id = etape.formation_id GROUP BY formation.id, formation.titre ORDER BY formation.titre`)).rows;
  }

  async auditExport(userId: string, lines: number): Promise<void> {
    await this.db.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, new_values) VALUES ($1, 'SUPPORT_EXPORTED', 'ACCOMPAGNEMENT', $2)`, [userId, JSON.stringify({ lignes: lines })]);
  }

  private async lockPlan(client: PoolClient, agentId: string, planId: string) {
    found((await client.query(`SELECT 1 FROM accompagnement_plans WHERE id = $1 AND agent_id = $2 AND statut = 'OUVERT' FOR UPDATE`, [planId, agentId])).rows[0], 'Plan introuvable, clos ou confié à un autre agent');
  }

  private async lockPlanOfStep(client: PoolClient, agentId: string, stepId: string) {
    const step = found((await client.query<{ planId: string }>('SELECT plan_id AS "planId" FROM accompagnement_etapes WHERE id = $1', [stepId])).rows[0], 'Étape introuvable');
    await this.lockPlan(client, agentId, step.planId);
  }

  /** Every change and its trace are in one transaction. */
  private write(userId: string, action: string, values: object, work: (client: PoolClient) => Promise<{ id: string }>): Promise<{ id: string }> {
    return this.db.transaction(async (client) => {
      const { id } = await work(client);
      await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1, $2, 'ACCOMPAGNEMENT', $3, $4)`, [userId, action, id, JSON.stringify(values)]);
      return { id };
    });
  }
}

function found<T>(row: T | undefined, message: string): T {
  if (!row) throw new NotFoundException(message);
  return row;
}

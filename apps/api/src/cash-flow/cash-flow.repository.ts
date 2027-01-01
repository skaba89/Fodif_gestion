import { Injectable } from '@nestjs/common';
import { PoolClient, QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { CashFlowMonth, CashFlowReport, CONSENT_TEXT_VERSION } from './cash-flow-contract';

export interface ConsentRow extends QueryResultRow { id: string; source: string; versionTexte: string; donneAt: Date; derniereLectureAt: Date | null }
export interface MonthRow extends QueryResultRow, CashFlowMonth { source: string; arreteAt: Date }

@Injectable()
export class CashFlowRepository {
  constructor(private readonly db: DatabaseService) {}

  async activeConsent(companyId: string): Promise<ConsentRow | null> {
    return (await this.db.query<ConsentRow>(
      `SELECT id, source, version_texte AS "versionTexte", donne_at AS "donneAt", derniere_lecture_at AS "derniereLectureAt"
       FROM tresorerie_consentements WHERE entreprise_id = $1 AND revoque_at IS NULL`, [companyId])).rows[0] ?? null;
  }

  async months(companyId: string): Promise<MonthRow[]> {
    return (await this.db.query<MonthRow>(
      `SELECT TO_CHAR(mois, 'YYYY-MM') AS mois, source, solde_debut AS "soldeDebut", encaissements, decaissements, solde_fin AS "soldeFin", complet, arrete_at AS "arreteAt"
       FROM tresorerie_mois WHERE entreprise_id = $1 ORDER BY tresorerie_mois.mois DESC, source LIMIT 48`, [companyId])).rows;
  }

  async companyOfApplication(dossierId: string): Promise<string | null> {
    return (await this.db.query<{ id: string }>(
      `SELECT entreprise_id AS id FROM dossiers_financement WHERE id = $1 AND statut <> 'BROUILLON'`, [dossierId])).rows[0]?.id ?? null;
  }

  async consent(companyId: string, userId: string, source: string): Promise<void> {
    await this.db.transaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO tresorerie_consentements (entreprise_id, source, version_texte, donne_par) VALUES ($1,$2,$3,$4)
         ON CONFLICT (entreprise_id) WHERE revoque_at IS NULL DO NOTHING RETURNING id`, [companyId, source, CONSENT_TEXT_VERSION, userId]);
      if (inserted.rows[0]) await this.audit(client, userId, 'CASHFLOW_CONSENT_GIVEN', inserted.rows[0].id, { source, versionTexte: CONSENT_TEXT_VERSION });
    });
  }

  /** Withdrawing the consent deletes what it allowed; the proof of both dates stays. */
  async revoke(companyId: string, userId: string): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const row = (await client.query<{ id: string }>(
        `UPDATE tresorerie_consentements SET revoque_par = $2, revoque_at = NOW() WHERE entreprise_id = $1 AND revoque_at IS NULL RETURNING id`, [companyId, userId])).rows[0];
      if (!row) return false;
      const deleted = await client.query('DELETE FROM tresorerie_mois WHERE entreprise_id = $1 AND consentement_id IS NOT NULL', [companyId]);
      await this.audit(client, userId, 'CASHFLOW_CONSENT_REVOKED', row.id, { moisSupprimes: deleted.rowCount ?? 0 });
      return true;
    });
  }

  /** False when the consent was withdrawn while the source was answering: nothing is then written. */
  async storeShared(companyId: string, consentId: string, userId: string, report: CashFlowReport): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const consent = (await client.query<{ source: string }>(
        'SELECT source FROM tresorerie_consentements WHERE id = $1 AND entreprise_id = $2 AND revoque_at IS NULL FOR UPDATE', [consentId, companyId])).rows[0];
      if (!consent) return false;
      for (const month of report.mois) await this.upsert(client, companyId, userId, consent.source, consentId, month, report.arreteAt);
      await client.query('UPDATE tresorerie_consentements SET derniere_lecture_at = NOW() WHERE id = $1', [consentId]);
      await this.audit(client, userId, 'CASHFLOW_SHARED_READ', consentId, { mois: report.mois.length });
      return true;
    });
  }

  async storeManual(companyId: string, userId: string, month: CashFlowMonth): Promise<void> {
    await this.db.transaction(async (client) => {
      await this.upsert(client, companyId, userId, 'MANUEL', null, month, new Date().toISOString());
      await this.audit(client, userId, 'CASHFLOW_MANUAL_ENTRY', companyId, { mois: month.mois });
    });
  }

  private async upsert(client: PoolClient, companyId: string, userId: string, source: string, consentId: string | null, month: CashFlowMonth, arreteAt: string) {
    await client.query(
      `INSERT INTO tresorerie_mois (entreprise_id, mois, source, consentement_id, solde_debut, encaissements, decaissements, solde_fin, complet, arrete_at, saisi_par)
       VALUES ($1, TO_DATE($2, 'YYYY-MM'), $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (entreprise_id, mois, source) DO UPDATE SET consentement_id = EXCLUDED.consentement_id, solde_debut = EXCLUDED.solde_debut,
         encaissements = EXCLUDED.encaissements, decaissements = EXCLUDED.decaissements, solde_fin = EXCLUDED.solde_fin, complet = EXCLUDED.complet,
         arrete_at = EXCLUDED.arrete_at, saisi_par = EXCLUDED.saisi_par, updated_at = NOW()`,
      [companyId, month.mois, source, consentId, month.soldeDebut, month.encaissements, month.decaissements, month.soldeFin, month.complet, arreteAt, userId]);
  }

  // No amount in the audit log: it outlives a withdrawn consent.
  private async audit(client: PoolClient, userId: string, action: string, id: string, values: unknown) {
    await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1,$2,'TRESORERIE',$3,$4)`,
      [userId, action, id, JSON.stringify(values)]);
  }
}

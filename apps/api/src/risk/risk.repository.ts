import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient, QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { ProposeThresholdDto } from './dto/risk.dto';
import { buildRiskReport, Exposure, Indicator, RiskReport } from './risk-policy';

export interface ThresholdRow extends QueryResultRow {
  id: string; indicateur: Indicator; seuilPct: string; sourceReference: string; statut: string; proposePar: string; decidePar: string | null;
}
export interface SnapshotRow extends QueryResultRow { id: string; expositionTotale: string; creeAt: Date; creePar: string }

@Injectable()
export class RiskRepository {
  constructor(private readonly db: DatabaseService) {}

  async report(): Promise<RiskReport> {
    const [rows, thresholds] = await Promise.all([
      this.db.query<Exposure & QueryResultRow>(`
        SELECT nature, entreprise_id AS "entrepriseId", raison_sociale AS "raisonSociale", banque_id AS "banqueId", banque,
          secteur_id AS "secteurId", secteur, region_id AS "regionId", region, exposition, retard, jours_retard::INT AS "joursRetard"
        FROM analytics.vw_risk_exposure ORDER BY nature, numero`),
      this.db.query<{ indicateur: Indicator; seuilPct: string }>(
        `SELECT indicateur, seuil_pct AS "seuilPct" FROM risque_seuils WHERE statut = 'ACTIF' ORDER BY indicateur`),
    ]);
    return buildRiskReport(rows.rows, thresholds.rows);
  }

  /** Payments not linked to an instalment: the exposure ignores them, so they must be visible. */
  async unallocatedPayments(): Promise<number> {
    return (await this.db.query<{ total: number }>('SELECT COUNT(*)::INT AS total FROM remboursements WHERE echeance_id IS NULL')).rows[0].total;
  }

  async thresholds(): Promise<ThresholdRow[]> {
    return (await this.db.query<ThresholdRow>(`
      SELECT seuil.id, seuil.indicateur, seuil.seuil_pct AS "seuilPct", seuil.source_reference AS "sourceReference", seuil.statut,
        maker.email AS "proposePar", checker.email AS "decidePar"
      FROM risque_seuils seuil JOIN utilisateurs maker ON maker.id = seuil.propose_par
      LEFT JOIN utilisateurs checker ON checker.id = seuil.decide_par
      WHERE seuil.statut IN ('PROPOSE', 'ACTIF') ORDER BY seuil.indicateur, seuil.propose_at DESC LIMIT 100`)).rows;
  }

  async proposeThreshold(actorId: string, dto: ProposeThresholdDto): Promise<void> {
    await this.db.transaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO risque_seuils (indicateur, seuil_pct, source_reference, propose_par) VALUES ($1,$2,$3,$4) RETURNING id`,
        [dto.indicateur, dto.seuilPct, dto.sourceReference.trim(), actorId],
      );
      await this.audit(client, actorId, 'RISK_THRESHOLD_PROPOSED', inserted.rows[0].id, dto);
    });
  }

  async decideThreshold(actorId: string, id: string, accepted: boolean): Promise<void> {
    await this.db.transaction(async (client) => {
      // One decision at a time: the previous threshold is replaced in the same transaction.
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('risque_seuils'))`);
      const row = (await client.query<{ indicateur: string; statut: string; proposePar: string }>(
        `SELECT indicateur, statut, propose_par AS "proposePar" FROM risque_seuils WHERE id = $1 FOR UPDATE`, [id],
      )).rows[0];
      if (!row) throw new NotFoundException('Seuil introuvable');
      if (row.statut !== 'PROPOSE') throw new ConflictException('Ce seuil a déjà été décidé');
      if (accepted && row.proposePar === actorId) throw new ConflictException('Le seuil doit être validé par un second acteur Direction');
      if (accepted) await client.query(`UPDATE risque_seuils SET statut = 'REMPLACE' WHERE indicateur = $1 AND statut = 'ACTIF'`, [row.indicateur]);
      await client.query('UPDATE risque_seuils SET statut = $3, decide_par = $2, decide_at = NOW() WHERE id = $1', [id, actorId, accepted ? 'ACTIF' : 'REFUSE']);
      await this.audit(client, actorId, accepted ? 'RISK_THRESHOLD_APPROVED' : 'RISK_THRESHOLD_REFUSED', id, { indicateur: row.indicateur });
    });
  }

  async snapshots(): Promise<SnapshotRow[]> {
    return (await this.db.query<SnapshotRow>(`
      SELECT instantane.id, instantane.exposition_totale AS "expositionTotale", instantane.cree_at AS "creeAt", auteur.email AS "creePar"
      FROM risque_instantanes instantane JOIN utilisateurs auteur ON auteur.id = instantane.cree_par
      ORDER BY instantane.cree_at DESC LIMIT 24`)).rows;
  }

  async snapshot(id: string): Promise<{ id: string; creeAt: Date; contenu: RiskReport }> {
    const row = (await this.db.query<{ id: string; creeAt: Date; contenu: RiskReport }>(
      'SELECT id, cree_at AS "creeAt", contenu FROM risque_instantanes WHERE id = $1', [id])).rows[0];
    if (!row) throw new NotFoundException('Instantané introuvable');
    return row;
  }

  async createSnapshot(actorId: string): Promise<void> {
    const report = await this.report();
    await this.db.transaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        'INSERT INTO risque_instantanes (contenu, exposition_totale, cree_par) VALUES ($1::jsonb,$2,$3) RETURNING id',
        [JSON.stringify(report), report.expositionTotale, actorId],
      );
      await this.audit(client, actorId, 'RISK_SNAPSHOT_CREATED', inserted.rows[0].id, { expositionTotale: report.expositionTotale });
    });
  }

  private async audit(client: PoolClient, actorId: string, action: string, id: string, values: unknown) {
    await client.query(
      `INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1,$2,'RISQUE',$3,$4::jsonb)`,
      [actorId, action, id, JSON.stringify(values)],
    );
  }
}

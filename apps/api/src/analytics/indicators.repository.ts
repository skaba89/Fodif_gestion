import { Injectable } from '@nestjs/common';
import { QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { IndicatorDetailQueryDto, IndicatorQueryDto } from './dto/indicator-query.dto';
import { IndicatorCode, IndicatorTotal } from './indicator-contract';

export const PAGE_SIZE = 50;
export const EXPORT_LIMIT = 10_000;
export interface FactRow extends QueryResultRow {
  reference: string; date: string | null; montant: string; raisonSociale: string;
  region: string | null; secteur: string | null; programme: string | null; produit: string | null; banque: string | null;
}
export interface BreakdownRow extends QueryResultRow { indicateur: IndicatorCode; id: string | null; nom: string | null; nombre: number; montant: string }
export interface ControlRow extends QueryResultRow { indicateur: IndicatorCode; indicateurMontant: string; sourceMontant: string; concordant: boolean }

// Undated facts (today's exposure) ignore the period, as their definition says.
const FILTER = `($1::uuid IS NULL OR region_id = $1) AND ($2::uuid IS NULL OR secteur_id = $2)
  AND ($3::uuid IS NULL OR programme_id = $3) AND ($4::uuid IS NULL OR banque_id = $4)
  AND (date_fait IS NULL OR (($5::date IS NULL OR date_fait >= $5) AND ($6::date IS NULL OR date_fait <= $6)))`;
const values = (query: IndicatorQueryDto) => [query.regionId, query.secteurId, query.programmeId, query.banqueId, query.from, query.to].map((value) => value ?? null);

// Fixed column names, chosen by a validated key: no user text reaches the SQL.
const AXIS = {
  REGION: ['region_id', 'region'], SECTEUR: ['secteur_id', 'secteur'], PROGRAMME: ['programme_id', 'programme'],
  BANQUE: ['banque_id', 'banque'], PRODUIT: ['produit', 'produit'],
} as const;

const FACT_COLUMNS = `reference, TO_CHAR(date_fait, 'YYYY-MM-DD') AS date, montant::TEXT AS montant, raison_sociale AS "raisonSociale", region, secteur, programme, produit, banque`;
const FACT_ORDER = 'ORDER BY date_fait DESC NULLS LAST, reference, objet_id';

@Injectable()
export class IndicatorsRepository {
  constructor(private readonly db: DatabaseService) {}

  async totals(query: IndicatorQueryDto): Promise<IndicatorTotal[]> {
    return (await this.db.query<IndicatorTotal & QueryResultRow>(
      `SELECT indicateur, COUNT(*)::INT AS nombre, SUM(montant)::TEXT AS montant FROM analytics.vw_indicator_facts WHERE ${FILTER} GROUP BY indicateur`, values(query))).rows;
  }

  async breakdown(query: IndicatorQueryDto): Promise<BreakdownRow[]> {
    const [id, name] = AXIS[query.axe];
    return (await this.db.query<BreakdownRow>(
      `SELECT indicateur, ${id}::TEXT AS id, MAX(${name}) AS nom, COUNT(*)::INT AS nombre, SUM(montant)::TEXT AS montant
       FROM analytics.vw_indicator_facts WHERE ${FILTER} GROUP BY indicateur, ${id} ORDER BY indicateur, SUM(montant) DESC, nom NULLS LAST`, values(query))).rows;
  }

  async detail(query: IndicatorDetailQueryDto): Promise<FactRow[]> {
    return (await this.db.query<FactRow>(
      `SELECT ${FACT_COLUMNS} FROM analytics.vw_indicator_facts WHERE ${FILTER} AND indicateur = $7 ${FACT_ORDER} LIMIT ${PAGE_SIZE} OFFSET $8`,
      [...values(query), query.indicateur, (query.page - 1) * PAGE_SIZE])).rows;
  }

  async count(query: IndicatorDetailQueryDto): Promise<number> {
    return (await this.db.query<{ total: number }>(
      `SELECT COUNT(*)::INT AS total FROM analytics.vw_indicator_facts WHERE ${FILTER} AND indicateur = $7`, [...values(query), query.indicateur])).rows[0].total;
  }

  /** Rows and proof of the export are in one transaction: no file leaves without its trace. */
  async exportFacts(userId: string, query: IndicatorDetailQueryDto): Promise<FactRow[]> {
    return this.db.transaction(async (client) => {
      const rows = (await client.query<FactRow>(
        `SELECT ${FACT_COLUMNS} FROM analytics.vw_indicator_facts WHERE ${FILTER} AND indicateur = $7 ${FACT_ORDER} LIMIT ${EXPORT_LIMIT}`, [...values(query), query.indicateur])).rows;
      await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, new_values) VALUES ($1, 'INDICATOR_EXPORTED', 'INDICATEUR', $2)`,
        [userId, JSON.stringify({ ...query, lignes: rows.length })]);
      return rows;
    });
  }

  /** Whole-portfolio totals recomputed from the transaction tables: a join that lost or doubled a row shows here. */
  async controls(): Promise<ControlRow[]> {
    return (await this.db.query<ControlRow>(
      `SELECT source.indicateur, COALESCE(fact.montant, 0)::TEXT AS "indicateurMontant", source.montant::TEXT AS "sourceMontant",
         COALESCE(fact.montant, 0) = source.montant AND COALESCE(fact.nombre, 0) = source.nombre AS concordant
       FROM (
         SELECT 'DEMANDE' AS indicateur, COALESCE(SUM(montant_demande), 0) AS montant, COUNT(*) AS nombre FROM dossiers_financement WHERE statut <> 'BROUILLON'
         UNION ALL SELECT 'DECAISSE', COALESCE(SUM(montant), 0), COUNT(*) FROM decaissements WHERE statut = 'EFFECTUE'
         UNION ALL SELECT 'REMBOURSE', COALESCE(SUM(montant_paye), 0), COUNT(*) FROM remboursements
         UNION ALL SELECT 'ECHU', COALESCE(SUM(montant_total_du), 0), COUNT(*) FROM echeances WHERE date_echeance < CURRENT_DATE
       ) source LEFT JOIN (SELECT indicateur, SUM(montant) AS montant, COUNT(*) AS nombre FROM analytics.vw_indicator_facts GROUP BY indicateur) fact USING (indicateur)
       ORDER BY source.indicateur`)).rows;
  }

  async choices() {
    const [regions, secteurs, programmes, banques] = await Promise.all([
      'SELECT id, nom FROM regions ORDER BY nom', 'SELECT id, nom FROM secteurs_activite ORDER BY nom', 'SELECT id, nom FROM programmes_fodip ORDER BY nom',
      'SELECT id, raison_sociale AS nom FROM partenaires_bancaires ORDER BY raison_sociale',
    ].map(async (sql) => (await this.db.query<{ id: string; nom: string }>(sql)).rows));
    return { regions, secteurs, programmes, banques };
  }
}

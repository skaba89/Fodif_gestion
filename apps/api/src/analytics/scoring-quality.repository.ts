import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

/** Below this number of scores an average says nothing, and could point at one company. */
export const MIN_GROUP = 5;

// Same rows as the national cockpit: analytics.vw_dossier_portfolio holds the latest score of each application.
const SCORED = `SELECT p.*, s.id AS score_id, s.resultat_fragile FROM analytics.vw_dossier_portfolio p
  JOIN LATERAL (SELECT id, resultat_fragile FROM scores_dossier WHERE dossier_id = p.dossier_id ORDER BY updated_at DESC, calcule_at DESC LIMIT 1) s ON TRUE
  WHERE p.score_total IS NOT NULL`;

@Injectable()
export class ScoringQualityRepository {
  constructor(private readonly db: DatabaseService) {}

  async summary() {
    return (await this.db.query(
      `WITH note AS (${SCORED}), detail AS (
         SELECT d.score_dossier_id, BOOL_OR(d.donnee_manquante) AS manquante,
           BOOL_OR(d.provenance IS NULL) AS sans_provenance, BOOL_OR(COALESCE(TRIM(d.commentaire), '') = '') AS sans_justification
         FROM scores_details d GROUP BY d.score_dossier_id)
       SELECT COUNT(*)::int AS nombre, ROUND(AVG(score_total), 2)::text AS moyenne,
         COUNT(*) FILTER (WHERE niveau_risque = 'FAIBLE')::int AS faible, COUNT(*) FILTER (WHERE niveau_risque = 'MODERE')::int AS modere,
         COUNT(*) FILTER (WHERE niveau_risque = 'ELEVE')::int AS eleve,
         COUNT(*) FILTER (WHERE detail.manquante)::int AS "avecDonneeManquante", COUNT(*) FILTER (WHERE resultat_fragile)::int AS fragiles,
         COUNT(*) FILTER (WHERE detail.sans_provenance)::int AS "sansProvenance", COUNT(*) FILTER (WHERE detail.sans_justification)::int AS "sansJustification"
       FROM note LEFT JOIN detail ON detail.score_dossier_id = note.score_id`)).rows[0];
  }

  /** Difference between each group and the whole portfolio. A difference is a question to ask, never a proof of bias. */
  async groups() {
    return (await this.db.query(
      `WITH note AS (${SCORED}), reference AS (SELECT AVG(score_total) AS moyenne FROM note)
       SELECT axe.axe, axe.groupe, COUNT(*)::int AS nombre,
         CASE WHEN COUNT(*) >= $1 THEN ROUND(AVG(note.score_total), 2)::text END AS moyenne,
         CASE WHEN COUNT(*) >= $1 THEN ROUND(AVG(note.score_total) - MAX(reference.moyenne), 2)::text END AS ecart,
         CASE WHEN COUNT(*) >= $1 THEN ROUND(100.0 * COUNT(*) FILTER (WHERE note.recommandation = 'FAVORABLE') / COUNT(*), 2)::text END AS "favorablePct"
       FROM note CROSS JOIN reference JOIN entreprises e ON e.id = note.entreprise_id
       LEFT JOIN LATERAL (SELECT genre FROM entreprise_dirigeants WHERE entreprise_id = e.id AND dirigeant_principal ORDER BY created_at, id LIMIT 1) dirigeant ON TRUE
       CROSS JOIN LATERAL (VALUES
         ('REGION', note.region_nom), ('SECTEUR', note.secteur_nom), ('GENRE_DIRIGEANT', COALESCE(dirigeant.genre, 'Non renseigné')),
         ('TAILLE', CASE WHEN e.nombre_employes = 0 THEN 'Non renseigné' WHEN e.nombre_employes < 10 THEN '1 à 9 employés'
           WHEN e.nombre_employes < 50 THEN '10 à 49 employés' ELSE '50 employés et plus' END)) AS axe(axe, groupe)
       GROUP BY axe.axe, axe.groupe ORDER BY axe.axe, COUNT(*) DESC, axe.groupe`, [MIN_GROUP])).rows;
  }

  /** First against last calculation of the same application with the same model. */
  async stability() {
    return (await this.db.query(
      `WITH suite AS (
         SELECT COUNT(*) AS nombre, (ARRAY_AGG(score_total ORDER BY id))[1] AS premier, (ARRAY_AGG(score_total ORDER BY id DESC))[1] AS dernier,
           (ARRAY_AGG(niveau_risque ORDER BY id))[1] AS niveau_premier, (ARRAY_AGG(niveau_risque ORDER BY id DESC))[1] AS niveau_dernier
         FROM scores_calculs GROUP BY dossier_id, modele_id)
       SELECT COUNT(*)::int AS suivis, COUNT(*) FILTER (WHERE nombre > 1)::int AS recalcules,
         (ROUND(AVG(ABS(dernier - premier)) FILTER (WHERE nombre > 1), 2))::text AS "ecartMoyen",
         (MAX(ABS(dernier - premier)) FILTER (WHERE nombre > 1))::text AS "ecartMax",
         COUNT(*) FILTER (WHERE niveau_premier <> niveau_dernier)::int AS "changementsNiveau"
       FROM suite`)).rows[0];
  }

  /** Recommendation of the model against the human decision, which stays free to differ. */
  async decisions() {
    return (await this.db.query(
      `SELECT recommandation, decision, COUNT(*)::int AS nombre FROM analytics.vw_dossier_portfolio
       WHERE score_total IS NOT NULL AND decision IS NOT NULL GROUP BY recommandation, decision ORDER BY recommandation, decision`)).rows;
  }
}

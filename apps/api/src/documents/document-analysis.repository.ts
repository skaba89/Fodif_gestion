import { Injectable } from '@nestjs/common';
import { QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { ENGINE_VERSION, FieldCode, KnownCompany, ReadField } from './document-fields';

export interface AnalysisJob extends QueryResultRow, KnownCompany {
  id: string; typeDocument: string; mimeType: string; storageKey: string; checksumSha256: string;
}
export interface AnalysisOutcome { antivirus: 'SAIN' | 'INFECTE' | 'NON_CONTROLE' | null; pages: number | null; motif: string | null; champs: ReadField[] }
export interface Review { decision: 'CONFIRME' | 'CORRIGE' | 'REJETE'; valeur: string | null; motif: string | null }

@Injectable()
export class DocumentAnalysisRepository {
  constructor(private readonly db: DatabaseService) {}

  async applicationOf(documentId: string): Promise<string | null> {
    return (await this.db.query<{ id: string }>('SELECT dossier_id AS id FROM dossier_documents WHERE id = $1', [documentId])).rows[0]?.id ?? null;
  }

  /** One running analysis per document; asking twice returns the same one. */
  async request(documentId: string, userId: string): Promise<'OK' | 'NOT_FOUND' | 'SUPERSEDED'> {
    return this.db.transaction(async (client) => {
      const document = (await client.query<{ supersededBy: string | null }>(
        'SELECT superseded_by AS "supersededBy" FROM dossier_documents WHERE id = $1 FOR UPDATE', [documentId])).rows[0];
      if (!document) return 'NOT_FOUND';
      if (document.supersededBy) return 'SUPERSEDED';
      const inserted = await client.query(
        `INSERT INTO document_analyses (document_id, version_moteur, demande_par) VALUES ($1, $2, $3)
         ON CONFLICT (document_id) WHERE statut IN ('EN_ATTENTE', 'EN_COURS') DO NOTHING RETURNING id`, [documentId, ENGINE_VERSION, userId]);
      if (inserted.rows[0]) {
        await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values)
          VALUES ($1, 'DOCUMENT_ANALYSIS_REQUESTED', 'DOSSIER_DOCUMENT', $2, $3)`, [userId, documentId, JSON.stringify({ analyseId: inserted.rows[0].id, moteur: ENGINE_VERSION })]);
      }
      return 'OK';
    });
  }

  /** Takes one waiting job, or one whose instance stopped: no job is lost or run by two instances at once. */
  async claim(): Promise<AnalysisJob | null> {
    return (await this.db.query<AnalysisJob>(
      `UPDATE document_analyses lecture SET statut = 'EN_COURS', demarree_at = NOW()
       FROM dossier_documents doc JOIN dossiers_financement dossier ON dossier.id = doc.dossier_id
       JOIN entreprises entreprise ON entreprise.id = dossier.entreprise_id
       WHERE doc.id = lecture.document_id AND lecture.id = (
         SELECT id FROM document_analyses
         WHERE statut = 'EN_ATTENTE' OR (statut = 'EN_COURS' AND demarree_at < NOW() - INTERVAL '5 minutes')
         ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING lecture.id, doc.type_document AS "typeDocument", doc.mime_type AS "mimeType", doc.storage_key AS "storageKey",
         doc.checksum_sha256 AS "checksumSha256", entreprise.rccm, entreprise.nif`)).rows[0] ?? null;
  }

  async finish(id: string, outcome: AnalysisOutcome): Promise<void> {
    await this.db.transaction(async (client) => {
      const updated = await client.query(
        `UPDATE document_analyses SET statut = $2, motif = $3, antivirus = $4, pages = $5, terminee_at = NOW() WHERE id = $1 AND statut = 'EN_COURS'`,
        [id, outcome.motif ? 'MANUELLE' : 'TERMINEE', outcome.motif, outcome.antivirus, outcome.pages]);
      if (!updated.rowCount) return;
      for (const champ of outcome.champs) {
        await client.query(
          `INSERT INTO document_champs (analyse_id, code, valeur, page, confiance, format_valide, coherence, lecture) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [id, champ.code, champ.valeur, champ.page, champ.confiance, champ.formatValide, champ.coherence, champ.lecture]);
      }
    });
  }

  /** Latest analysis of the document, each field with its whole review history. */
  async latest(documentId: string) {
    const row = (await this.db.query<{ analyse: unknown }>(
      `SELECT (SELECT JSONB_BUILD_OBJECT('id', lecture.id, 'statut', lecture.statut, 'motif', lecture.motif, 'antivirus', lecture.antivirus,
          'pages', lecture.pages, 'moteur', lecture.version_moteur, 'demandeeAt', lecture.created_at,
          'champs', COALESCE((SELECT JSONB_AGG(JSONB_BUILD_OBJECT('id', champ.id, 'code', champ.code, 'valeur', champ.valeur, 'page', champ.page,
              'confiance', champ.confiance, 'formatValide', champ.format_valide, 'coherence', champ.coherence, 'lecture', champ.lecture,
              'revues', COALESCE((SELECT JSONB_AGG(JSONB_BUILD_OBJECT('decision', revue.decision, 'valeur', revue.valeur, 'motif', revue.motif,
                  'par', auteur.email, 'at', revue.created_at) ORDER BY revue.id DESC)
                FROM document_champ_revues revue JOIN utilisateurs auteur ON auteur.id = revue.revue_par WHERE revue.champ_id = champ.id), '[]'::jsonb)
            ) ORDER BY champ.code) FROM document_champs champ WHERE champ.analyse_id = lecture.id), '[]'::jsonb))
         FROM document_analyses lecture WHERE lecture.document_id = doc.id ORDER BY lecture.created_at DESC LIMIT 1) AS analyse
       FROM dossier_documents doc WHERE doc.id = $1`, [documentId])).rows[0];
    return row ? { analyse: row.analyse } : null;
  }

  async field(documentId: string, fieldId: string) {
    return (await this.db.query<{ code: FieldCode; valeur: string | null; formatValide: boolean; lecture: 'TEXTE' | 'OCR' }>(
      `SELECT champ.code, champ.valeur, champ.format_valide AS "formatValide", champ.lecture FROM document_champs champ
       JOIN document_analyses lecture ON lecture.id = champ.analyse_id WHERE champ.id = $1 AND lecture.document_id = $2`, [fieldId, documentId])).rows[0] ?? null;
  }

  async review(documentId: string, fieldId: string, userId: string, review: Review): Promise<void> {
    await this.db.transaction(async (client) => {
      await client.query(`INSERT INTO document_champ_revues (champ_id, decision, valeur, motif, revue_par) VALUES ($1,$2,$3,$4,$5)`,
        [fieldId, review.decision, review.valeur, review.motif, userId]);
      // The value stays in the review table: the audit log only says who decided what.
      await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values)
        VALUES ($1, 'DOCUMENT_FIELD_REVIEWED', 'DOSSIER_DOCUMENT', $2, $3)`, [userId, documentId, JSON.stringify({ champId: fieldId, decision: review.decision })]);
    });
  }
}

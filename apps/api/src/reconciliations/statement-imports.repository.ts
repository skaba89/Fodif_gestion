import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient, QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { StatementLine } from './statement-csv';

export interface ImportRow extends QueryResultRow { id: string; statut: string }
export interface ImportLineRow extends QueryResultRow { reference: string; controle: 'NOUVEAU' | 'DIFFERENT' | 'DEJA_PRESENT' }

const SUMMARY = `releve.id, releve.partenaire_bancaire_id AS "banqueId", banque.raison_sociale AS "banqueNom",
  releve.nom_fichier AS "nomFichier", releve.empreinte_sha256 AS empreinte, releve.format, releve.statut,
  jsonb_array_length(releve.lignes) AS "nbLignes", releve.nb_integrees AS "nbIntegrees",
  releve.total_debit::TEXT AS "totalDebit", releve.total_credit::TEXT AS "totalCredit",
  importeur.email AS "importePar", releve.importe_at AS "importeAt",
  controleur.email AS "controlePar", releve.controle_at AS "controleAt", releve.motif_rejet AS "motifRejet"`;
const SOURCE = `FROM imports_releves_bancaires releve
  JOIN partenaires_bancaires banque ON banque.id = releve.partenaire_bancaire_id
  JOIN utilisateurs importeur ON importeur.id = releve.importe_par
  LEFT JOIN utilisateurs controleur ON controleur.id = releve.controle_par`;
/** Each imported line next to the movement already holding the same bank reference, if any. */
const LINES = `FROM imports_releves_bancaires releve
  CROSS JOIN LATERAL jsonb_to_recordset(releve.lignes) AS ligne(
    reference TEXT, "dateOperation" DATE, "dateValeur" DATE, sens TEXT, montant NUMERIC(20,2), libelle TEXT)
  LEFT JOIN mouvements_bancaires mouvement
    ON mouvement.partenaire_bancaire_id = releve.partenaire_bancaire_id AND mouvement.reference_externe = ligne.reference
  WHERE releve.id = $1`;
const DIFFERENT = `(mouvement.date_operation, mouvement.sens, mouvement.montant)
  IS DISTINCT FROM (ligne."dateOperation", ligne.sens, ligne.montant)`;

@Injectable()
export class StatementImportsRepository {
  constructor(private readonly db: DatabaseService) {}

  async list() {
    return (await this.db.query(`SELECT ${SUMMARY} ${SOURCE} ORDER BY releve.importe_at DESC LIMIT 20`)).rows;
  }

  async find(id: string) {
    const [summary, lines] = await Promise.all([
      this.db.query<ImportRow>(`SELECT ${SUMMARY} ${SOURCE} WHERE releve.id = $1`, [id]),
      this.db.query<ImportLineRow>(
        `SELECT ligne.reference, ligne."dateOperation"::TEXT AS "dateOperation", ligne."dateValeur"::TEXT AS "dateValeur",
          ligne.sens, ligne.montant::TEXT AS montant, ligne.libelle,
          CASE WHEN mouvement.id IS NULL THEN 'NOUVEAU' WHEN ${DIFFERENT} THEN 'DIFFERENT' ELSE 'DEJA_PRESENT' END AS controle
         ${LINES} ORDER BY ligne."dateOperation", ligne.reference`,
        [id],
      ),
    ]);
    if (!summary.rows[0]) throw new NotFoundException('Import de relevé introuvable.');
    return { ...summary.rows[0], lignes: lines.rows };
  }

  async create(userId: string, input: {
    banqueId: string; nomFichier: string; empreinte: string; format: string;
    lines: StatementLine[]; totalDebit: string; totalCredit: string;
  }): Promise<string> {
    return this.db.transaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO imports_releves_bancaires (
          partenaire_bancaire_id, nom_fichier, empreinte_sha256, format, lignes, total_debit, total_credit, importe_par
        ) SELECT banque.id, $2, $3, $4, $5, $6, $7, $8
          FROM partenaires_bancaires banque WHERE banque.id = $1 AND banque.actif = TRUE
        ON CONFLICT (partenaire_bancaire_id, empreinte_sha256) WHERE statut <> 'REJETE' DO NOTHING
        RETURNING id`,
        [input.banqueId, input.nomFichier, input.empreinte, input.format, JSON.stringify(input.lines),
          input.totalDebit, input.totalCredit, userId],
      );
      if (!inserted.rows[0]) {
        const bank = await client.query(`SELECT 1 FROM partenaires_bancaires WHERE id = $1 AND actif = TRUE`, [input.banqueId]);
        if (!bank.rows[0]) throw new NotFoundException('Banque partenaire active introuvable.');
        throw new ConflictException('Ce fichier a déjà été importé pour cette banque.');
      }
      await this.audit(client, userId, 'IMPORT_BANK_STATEMENT', inserted.rows[0].id, {
        banqueId: input.banqueId, empreinte: input.empreinte, format: input.format, nbLignes: input.lines.length,
        totalDebit: input.totalDebit, totalCredit: input.totalCredit,
      });
      return inserted.rows[0].id;
    });
  }

  /** Creates the movements only: matching them with an operation stays a separate human action. */
  async integrate(userId: string, id: string): Promise<void> {
    await this.db.transaction(async (client) => {
      const importer = await this.lockPending(client, id);
      if (importer === userId) throw new ConflictException('Le contrôle doit être réalisé par un second acteur Direction.');
      // Same insertion order for every file: two overlapping statements then wait instead of deadlocking.
      const inserted = await client.query(
        `INSERT INTO mouvements_bancaires (
          partenaire_bancaire_id, reference_externe, date_operation, date_valeur, sens, montant, libelle, lot_import, created_by
        ) SELECT releve.partenaire_bancaire_id, ligne.reference, ligne."dateOperation", ligne."dateValeur", ligne.sens,
          ligne.montant, ligne.libelle, releve.id::TEXT, releve.importe_par
        ${LINES} AND mouvement.id IS NULL ORDER BY ligne.reference
        ON CONFLICT (partenaire_bancaire_id, reference_externe) DO NOTHING`,
        [id],
      );
      // Checked after the insert, so that a movement recorded meanwhile is compared too.
      const different = await client.query<{ reference: string }>(
        `SELECT ligne.reference ${LINES} AND ${DIFFERENT} ORDER BY ligne.reference LIMIT 10`, [id],
      );
      if (different.rows.length) {
        throw new ConflictException(`Ces références existent déjà avec une date, un sens ou un montant différent : ${different.rows.map((row) => row.reference).join(', ')}.`);
      }
      await client.query(
        `UPDATE imports_releves_bancaires SET statut = 'INTEGRE', controle_par = $2, controle_at = NOW(), nb_integrees = $3 WHERE id = $1`,
        [id, userId, inserted.rowCount],
      );
      await this.audit(client, userId, 'INTEGRATE_BANK_STATEMENT', id, { nbIntegrees: inserted.rowCount });
    });
  }

  async reject(userId: string, id: string, motif: string): Promise<void> {
    await this.db.transaction(async (client) => {
      await this.lockPending(client, id);
      await client.query(
        `UPDATE imports_releves_bancaires SET statut = 'REJETE', controle_par = $2, controle_at = NOW(), motif_rejet = $3 WHERE id = $1`,
        [id, userId, motif],
      );
      await this.audit(client, userId, 'REJECT_BANK_STATEMENT', id, { motif });
    });
  }

  private async lockPending(client: PoolClient, id: string): Promise<string> {
    const row = (await client.query<{ statut: string; importePar: string }>(
      `SELECT statut, importe_par AS "importePar" FROM imports_releves_bancaires WHERE id = $1 FOR UPDATE`, [id],
    )).rows[0];
    if (!row) throw new NotFoundException('Import de relevé introuvable.');
    if (row.statut !== 'EN_CONTROLE') throw new ConflictException('Cet import a déjà été contrôlé.');
    return row.importePar;
  }

  private async audit(client: PoolClient, userId: string, action: string, entityId: string, values: unknown) {
    await client.query(
      `INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1, $2, 'IMPORT_RELEVE_BANCAIRE', $3, $4)`,
      [userId, action, entityId, JSON.stringify(values)],
    );
  }
}

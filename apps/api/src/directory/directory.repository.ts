import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient, QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { AGREEMENT_VERSION } from './directory-policy';
import { NeedDto, ProfileDto, ReviewPublicationDto, SearchDirectoryDto } from './dto/directory.dto';

const PAGE_SIZE = 20;
const MAX_OPEN_NEEDS = 20;
const COMPANY = `JOIN entreprises entreprise ON entreprise.id = publication.entreprise_id AND entreprise.deleted_at IS NULL
  LEFT JOIN regions region ON region.id = entreprise.region_id LEFT JOIN secteurs_activite secteur ON secteur.id = entreprise.secteur_id`;
const PUBLIC_COLUMNS = `publication.id, publication.type, publication.titre, publication.description, publication.maillon,
  TO_CHAR(publication.date_limite, 'YYYY-MM-DD') AS "dateLimite", entreprise.raison_sociale AS "raisonSociale", region.nom AS region, secteur.nom AS secteur`;
const live = (alias: string) => `(${alias}.statut = 'PUBLIEE' AND (${alias}.date_limite IS NULL OR ${alias}.date_limite >= CURRENT_DATE))`;

@Injectable()
export class DirectoryRepository {
  constructor(private readonly db: DatabaseService) {}

  async search(entrepriseId: string, query: SearchDirectoryDto) {
    const filter = `publication.type = $1 AND ${live('publication')} AND ($2::text IS NULL OR publication.maillon = $2)
      AND ($3::uuid IS NULL OR entreprise.region_id = $3) AND ($4::uuid IS NULL OR entreprise.secteur_id = $4)
      AND ($5::text IS NULL OR publication.titre ILIKE $5 OR publication.description ILIKE $5 OR entreprise.raison_sociale ILIKE $5)`;
    const text = query.q?.trim();
    const values = [query.type, query.maillon ?? null, query.regionId ?? null, query.secteurId ?? null, text ? `%${text.replace(/[\\%_]/g, '\\$&')}%` : null];
    const [total, results, regions, sectors] = await Promise.all([
      this.db.query<{ total: number }>(`SELECT COUNT(*)::INT AS total FROM annuaire_publications publication ${COMPANY} WHERE ${filter}`, values),
      this.db.query(`SELECT ${PUBLIC_COLUMNS}, publication.entreprise_id = $6 AS "estLaMienne" FROM annuaire_publications publication ${COMPANY} WHERE ${filter}
        ORDER BY entreprise.raison_sociale, publication.titre, publication.id LIMIT ${PAGE_SIZE} OFFSET $7`, [...values, entrepriseId, (query.page - 1) * PAGE_SIZE]),
      this.db.query('SELECT id, nom FROM regions ORDER BY nom'),
      this.db.query('SELECT id, nom FROM secteurs_activite WHERE actif ORDER BY nom'),
    ]);
    return { total: total.rows[0].total, page: query.page, pages: Math.max(1, Math.ceil(total.rows[0].total / PAGE_SIZE)), resultats: results.rows, filtres: { regions: regions.rows, secteurs: sectors.rows } };
  }

  async own(entrepriseId: string) {
    const [publications, relations] = await Promise.all([
      this.db.query(`SELECT id, type, titre, description, maillon, contact_email AS "contactEmail", TO_CHAR(date_limite, 'YYYY-MM-DD') AS "dateLimite", statut, version, motif
        FROM annuaire_publications WHERE entreprise_id = $1 ORDER BY type DESC, created_at DESC, id`, [entrepriseId]),
      // The address appears only once accepted, and disappears as soon as either side withdraws.
      this.db.query(`SELECT relation.id, relation.statut, besoin.titre AS besoin, besoin.entreprise_id = $1 AS "aDecider", autre_entreprise.raison_sociale AS "autreEntreprise",
          CASE WHEN relation.statut = 'ACCEPTEE' AND ${live('besoin')} AND ${live('fiche')} THEN autre.contact_email END AS "contactEmail"
        FROM annuaire_relations relation
        JOIN annuaire_publications besoin ON besoin.id = relation.besoin_id JOIN annuaire_publications fiche ON fiche.id = relation.fiche_id
        JOIN annuaire_publications autre ON autre.id = CASE WHEN besoin.entreprise_id = $1 THEN fiche.id ELSE besoin.id END
        JOIN entreprises autre_entreprise ON autre_entreprise.id = autre.entreprise_id
        WHERE (besoin.entreprise_id = $1 OR fiche.entreprise_id = $1) AND ${live('besoin')} AND ${live('fiche')} ORDER BY relation.propose_at DESC, relation.id`, [entrepriseId]),
    ]);
    return { publications: publications.rows, relations: relations.rows };
  }

  /** Any change takes the profile offline until someone checks the new text. */
  async saveProfile(userId: string, entrepriseId: string, dto: ProfileDto): Promise<{ id: string }> {
    return this.db.transaction(async (client) => {
      const saved = (await client.query<{ id: string; version: number }>(
        `INSERT INTO annuaire_publications (type, entreprise_id, titre, description, maillon, contact_email, accord_version, accord_par)
         VALUES ('FICHE', $1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (entreprise_id) WHERE type = 'FICHE' DO UPDATE SET titre = EXCLUDED.titre, description = EXCLUDED.description, maillon = EXCLUDED.maillon,
           contact_email = EXCLUDED.contact_email, accord_version = EXCLUDED.accord_version, accord_par = EXCLUDED.accord_par, accord_at = NOW(),
           statut = 'SOUMISE', version = annuaire_publications.version + 1, decide_par = NULL, decide_at = NULL, motif = NULL
         RETURNING id, version`, [entrepriseId, dto.titre.trim(), dto.description.trim(), dto.maillon, dto.contactEmail.trim(), AGREEMENT_VERSION, userId])).rows[0];
      await this.audit(client, userId, 'DIRECTORY_SUBMITTED', saved.id, { type: 'FICHE', version: saved.version, accord: AGREEMENT_VERSION, titre: dto.titre, description: dto.description });
      return { id: saved.id };
    });
  }

  async addNeed(userId: string, entrepriseId: string, dto: NeedDto): Promise<{ id: string }> {
    return this.db.transaction(async (client) => {
      await client.query('SELECT 1 FROM entreprises WHERE id = $1 FOR UPDATE', [entrepriseId]);
      const open = (await client.query<{ total: number }>(
        `SELECT COUNT(*)::INT AS total FROM annuaire_publications WHERE entreprise_id = $1 AND type = 'BESOIN' AND statut IN ('SOUMISE', 'PUBLIEE') AND date_limite >= CURRENT_DATE`, [entrepriseId])).rows[0].total;
      if (open >= MAX_OPEN_NEEDS) throw new ConflictException(`Votre entreprise a déjà ${MAX_OPEN_NEEDS} besoins en cours`);
      const saved = (await client.query<{ id: string }>(
        `INSERT INTO annuaire_publications (type, entreprise_id, titre, description, maillon, contact_email, date_limite, accord_version, accord_par)
         VALUES ('BESOIN', $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [entrepriseId, dto.titre.trim(), dto.description.trim(), dto.maillon, dto.contactEmail.trim(), dto.dateLimite, AGREEMENT_VERSION, userId])).rows[0];
      await this.audit(client, userId, 'DIRECTORY_SUBMITTED', saved.id, { type: 'BESOIN', version: 1, accord: AGREEMENT_VERSION, titre: dto.titre, description: dto.description });
      return saved;
    });
  }

  async withdraw(userId: string, entrepriseId: string, id: string): Promise<void> {
    await this.db.transaction(async (client) => {
      const result = await client.query(`UPDATE annuaire_publications SET statut = 'RETIREE' WHERE id = $1 AND entreprise_id = $2 AND statut <> 'RETIREE'`, [id, entrepriseId]);
      if (!result.rowCount) throw new NotFoundException('Publication introuvable ou déjà retirée');
      await this.audit(client, userId, 'DIRECTORY_WITHDRAWN', id, {});
    });
  }

  async pending() {
    return (await this.db.query(`SELECT ${PUBLIC_COLUMNS}, publication.version, publication.accord_at AS "accordAt" FROM annuaire_publications publication ${COMPANY}
      WHERE publication.statut = 'SOUMISE' ORDER BY publication.accord_at, publication.id LIMIT 100`)).rows;
  }

  async review(userId: string, id: string, dto: ReviewPublicationDto): Promise<void> {
    await this.db.transaction(async (client) => {
      const result = await client.query(
        `UPDATE annuaire_publications SET statut = $3, motif = $4, decide_par = $5, decide_at = NOW() WHERE id = $1 AND version = $2 AND statut = 'SOUMISE' AND accord_par <> $5`,
        [id, dto.version, dto.decision, dto.motif?.trim() || null, userId]);
      if (!result.rowCount) throw new ConflictException('Cette publication a changé ou a déjà été traitée : rechargez la page');
      await this.audit(client, userId, dto.decision === 'PUBLIEE' ? 'DIRECTORY_PUBLISHED' : 'DIRECTORY_REFUSED', id, { version: dto.version, motif: dto.motif ?? null });
    });
  }

  /** Repeating the request changes nothing. */
  async propose(userId: string, entrepriseId: string, needId: string): Promise<void> {
    await this.db.transaction(async (client) => {
      const need = (await client.query<{ entrepriseId: string }>(
        `SELECT entreprise_id AS "entrepriseId" FROM annuaire_publications besoin WHERE id = $1 AND type = 'BESOIN' AND ${live('besoin')} FOR SHARE`, [needId])).rows[0];
      if (!need) throw new NotFoundException('Ce besoin n’est plus publié');
      if (need.entrepriseId === entrepriseId) throw new ConflictException('Ce besoin est celui de votre entreprise');
      const profile = (await client.query<{ id: string }>(
        `SELECT id FROM annuaire_publications WHERE entreprise_id = $1 AND type = 'FICHE' AND statut = 'PUBLIEE' FOR SHARE`, [entrepriseId])).rows[0];
      if (!profile) throw new ForbiddenException('Publiez d’abord la fiche de votre entreprise');
      const relation = (await client.query<{ id: string }>(
        'INSERT INTO annuaire_relations (besoin_id, fiche_id, propose_par) VALUES ($1, $2, $3) ON CONFLICT (besoin_id, fiche_id) DO NOTHING RETURNING id', [needId, profile.id, userId])).rows[0];
      if (relation) await this.audit(client, userId, 'DIRECTORY_INTEREST_SENT', relation.id, { besoinId: needId, ficheId: profile.id });
    });
  }

  async decide(userId: string, entrepriseId: string, relationId: string, accepted: boolean): Promise<void> {
    await this.db.transaction(async (client) => {
      const result = await client.query(
        `UPDATE annuaire_relations relation SET statut = $3, decide_par = $4, decide_at = NOW() FROM annuaire_publications besoin
         WHERE relation.id = $1 AND besoin.id = relation.besoin_id AND besoin.entreprise_id = $2 AND relation.statut = 'PROPOSEE' AND relation.propose_par <> $4`,
        [relationId, entrepriseId, accepted ? 'ACCEPTEE' : 'DECLINEE', userId]);
      if (!result.rowCount) throw new NotFoundException('Demande introuvable ou déjà traitée');
      await this.audit(client, userId, accepted ? 'DIRECTORY_INTEREST_ACCEPTED' : 'DIRECTORY_INTEREST_DECLINED', relationId, {});
    });
  }

  async summary() {
    return (await this.db.query<QueryResultRow & { type: string; maillon: string; region: string; nombre: number }>(
      `SELECT publication.type, publication.maillon, COALESCE(region.nom, 'Non renseignée') AS region, COUNT(DISTINCT publication.entreprise_id)::INT AS nombre
       FROM annuaire_publications publication ${COMPANY} WHERE ${live('publication')} GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`)).rows;
  }

  async auditExport(userId: string, lines: number): Promise<void> {
    await this.db.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, new_values) VALUES ($1, 'DIRECTORY_EXPORTED', 'ANNUAIRE', $2)`, [userId, JSON.stringify({ lignes: lines })]);
  }

  private async audit(client: PoolClient, userId: string, action: string, id: string, values: object) {
    await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1, $2, 'ANNUAIRE', $3, $4)`, [userId, action, id, JSON.stringify(values)]);
  }
}

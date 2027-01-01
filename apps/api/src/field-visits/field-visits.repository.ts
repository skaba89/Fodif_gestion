import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient, QueryResultRow } from 'pg';
import { DatabaseService } from '../database/database.service';
import { ListVisitsDto, MAX_PHOTOS, PlanVisitDto, VisitPhotoDto, VisitReportDto } from './dto/field-visit.dto';

interface LockedVisit extends QueryResultRow { statut: string; revision: number; agentId: string; financementId: string }

const VISIT = `SELECT visite.id, visite.statut, visite.revision, visite.objet, visite.motif, TO_CHAR(visite.date_prevue, 'YYYY-MM-DD') AS "datePrevue",
    financement.numero_financement AS "numeroFinancement", entreprise.raison_sociale AS "raisonSociale",
    CONCAT_WS(' ', agent.prenom, agent.nom) AS agent,
    CASE WHEN rapport.id IS NULL THEN NULL ELSE JSONB_BUILD_OBJECT(
      'revision', rapport.revision, 'transmisAt', rapport.transmis_at,
      'dateVisite', TO_CHAR(rapport.date_visite, 'YYYY-MM-DD'), 'periode', TO_CHAR(rapport.periode, 'YYYY-MM-DD'),
      'nombreEmployes', rapport.nombre_employes, 'emploisFemmes', rapport.emplois_femmes, 'emploisCrees', rapport.emplois_crees, 'preuveEmploi', rapport.preuve_emploi,
      'chiffreAffaires', rapport.chiffre_affaires::TEXT, 'preuveCa', rapport.preuve_ca,
      'productionLocale', rapport.production_locale::TEXT, 'preuveProduction', rapport.preuve_production, 'commentaire', rapport.commentaire,
      'photos', COALESCE((SELECT JSONB_AGG(photo.id ORDER BY photo.numero) FROM visite_photos photo WHERE photo.cle = rapport.cle), '[]'::jsonb)
    ) END AS rapport
  FROM visites_terrain visite
  JOIN financements financement ON financement.id = visite.financement_id
  JOIN entreprises entreprise ON entreprise.id = financement.entreprise_id
  JOIN utilisateurs agent ON agent.id = visite.agent_id
  LEFT JOIN visite_rapports rapport ON rapport.visite_id = visite.id AND rapport.revision = visite.revision`;

@Injectable()
export class FieldVisitsRepository {
  constructor(private readonly db: DatabaseService) {}

  async list(query: ListVisitsDto) {
    const status = query.statut ?? null;
    const [total, visits] = await Promise.all([
      this.db.query<{ total: number }>('SELECT COUNT(*)::INT AS total FROM visites_terrain WHERE $1::text IS NULL OR statut = $1', [status]),
      this.db.query(`${VISIT} WHERE $1::text IS NULL OR visite.statut = $1 ORDER BY visite.date_prevue DESC, visite.id LIMIT $2 OFFSET $3`,
        [status, query.limite, (query.page - 1) * query.limite]),
    ]);
    return { total: total.rows[0].total, page: query.page, pages: Math.max(1, Math.ceil(total.rows[0].total / query.limite)), visites: visits.rows };
  }

  /** Visits the agent can still work on: nothing finished is sent to a device. */
  async mine(agentId: string) {
    return (await this.db.query(`${VISIT} WHERE visite.agent_id = $1 AND visite.statut IN ('PLANIFIEE', 'TRANSMISE', 'A_CORRIGER') ORDER BY visite.date_prevue, visite.id`, [agentId])).rows;
  }

  async choices() {
    const [financings, agents] = await Promise.all([
      this.db.query(`SELECT financement.id, financement.numero_financement || ' · ' || entreprise.raison_sociale AS nom FROM financements financement
        JOIN entreprises entreprise ON entreprise.id = financement.entreprise_id WHERE financement.statut = 'ACTIF' ORDER BY nom`),
      this.db.query(`SELECT utilisateur.id, CONCAT_WS(' ', utilisateur.prenom, utilisateur.nom) AS nom FROM utilisateurs utilisateur
        WHERE utilisateur.actif AND ${IS_AGENT} ORDER BY nom`),
    ]);
    return { financements: financings.rows, agents: agents.rows };
  }

  async plan(userId: string, dto: PlanVisitDto): Promise<{ id: string }> {
    return this.db.transaction(async (client) => {
      const visit = (await client.query<{ id: string }>(
        `INSERT INTO visites_terrain (financement_id, agent_id, date_prevue, objet, cree_par)
         SELECT financement.id, utilisateur.id, $3, $4, $5 FROM financements financement, utilisateurs utilisateur
         WHERE financement.id = $1 AND financement.statut = 'ACTIF' AND utilisateur.id = $2 AND utilisateur.id <> $5 AND utilisateur.actif AND ${IS_AGENT}
         RETURNING id`, [dto.financementId, dto.agentId, dto.datePrevue, dto.objet.trim(), userId])).rows[0];
      if (!visit) throw new BadRequestException('Choisissez un financement actif et un agent actif, autre que vous-même');
      await this.audit(client, userId, 'FIELD_VISIT_PLANNED', visit.id, dto);
      return visit;
    });
  }

  /** The same key again changes nothing; an outdated revision is refused, never merged or overwritten silently. */
  async report(agentId: string, visitId: string, dto: VisitReportDto): Promise<{ revision: number }> {
    return this.db.transaction(async (client) => {
      const visit = await this.lock(client, visitId);
      if (visit.agentId !== agentId) throw new NotFoundException('Visite introuvable');
      const known = (await client.query<{ visiteId: string; revision: number }>('SELECT visite_id AS "visiteId", revision FROM visite_rapports WHERE cle = $1', [dto.cle])).rows[0];
      if (known?.visiteId === visitId) return { revision: known.revision };
      if (known) throw new ConflictException('Cette clé d’envoi est déjà utilisée');
      if (['VALIDEE', 'ANNULEE'].includes(visit.statut)) throw new ConflictException('Cette visite est terminée : elle n’accepte plus de rapport');
      if (visit.revision !== dto.revision) throw new ConflictException('Un autre rapport a été transmis depuis votre saisie');
      const photos = dto.photos ?? 0;
      const received = (await client.query<{ total: number }>('SELECT COUNT(*)::INT AS total FROM visite_photos WHERE cle = $1 AND visite_id = $2', [dto.cle, visitId])).rows[0].total;
      if (received !== photos) throw new BadRequestException('Toutes les photos ne sont pas arrivées : transmettez de nouveau');
      const revision = visit.revision + 1;
      await client.query(
        `INSERT INTO visite_rapports (visite_id, revision, cle, date_visite, periode, consentement, nombre_employes, emplois_femmes, emplois_crees, preuve_emploi,
           chiffre_affaires, preuve_ca, production_locale, preuve_production, commentaire, transmis_par, photos, accord_photos)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
        [visitId, revision, dto.cle, dto.dateVisite, dto.periode, dto.consentement, dto.nombreEmployes ?? null, dto.emploisFemmes ?? null, dto.emploisCrees ?? null,
          dto.preuveEmploi ?? null, dto.chiffreAffaires ?? null, dto.preuveCa ?? null, dto.productionLocale ?? null, dto.preuveProduction ?? null, dto.commentaire?.trim() || null, agentId, photos, dto.accordPhotos ?? false]);
      await client.query(`UPDATE visites_terrain SET statut = 'TRANSMISE', revision = $2, motif = NULL, decide_par = NULL, decide_at = NULL WHERE id = $1`, [visitId, revision]);
      await this.audit(client, agentId, 'FIELD_REPORT_SENT', visitId, { revision, photos });
      return { revision };
    });
  }

  async assertOpen(agentId: string, visitId: string): Promise<void> {
    await this.db.transaction((client) => this.lockOpen(client, agentId, visitId));
  }

  /** False when this very photo is already there. */
  async addPhoto(agentId: string, visitId: string, photo: VisitPhotoDto & { storageKey: string; checksum: string }): Promise<boolean> {
    return this.db.transaction(async (client) => {
      await this.lockOpen(client, agentId, visitId);
      const waiting = (await client.query<{ total: number }>(
        'SELECT COUNT(*)::INT AS total FROM visite_photos photo WHERE visite_id = $1 AND NOT EXISTS (SELECT 1 FROM visite_rapports rapport WHERE rapport.cle = photo.cle)', [visitId])).rows[0].total;
      const known = (await client.query<{ visiteId: string; checksum: string }>(
        'SELECT visite_id AS "visiteId", checksum_sha256 AS checksum FROM visite_photos WHERE cle = $1 AND numero = $2', [photo.cle, photo.numero])).rows[0];
      if (known?.visiteId === visitId && known.checksum === photo.checksum) return false;
      const sent = (await client.query('SELECT 1 FROM visite_rapports WHERE cle = $1', [photo.cle])).rowCount;
      if (known || sent) throw new ConflictException('Ce rapport a déjà été transmis avec d’autres photos');
      if (waiting >= MAX_PHOTOS * 10) throw new ConflictException('Trop de photos sont en attente pour cette visite : transmettez d’abord un rapport');
      await client.query('INSERT INTO visite_photos (visite_id, cle, numero, storage_key, checksum_sha256, transmis_par) VALUES ($1, $2, $3, $4, $5, $6)',
        [visitId, photo.cle, photo.numero, photo.storageKey, photo.checksum, agentId]);
      return true;
    });
  }

  async discardUnsentPhotos(visitId: string): Promise<string[]> {
    return (await this.db.query<{ key: string }>(
      `DELETE FROM visite_photos photo WHERE visite_id = $1 AND NOT EXISTS (SELECT 1 FROM visite_rapports rapport WHERE rapport.cle = photo.cle) RETURNING storage_key AS key`, [visitId])).rows.map((row) => row.key);
  }

  /** Only a photo that belongs to a received report. */
  async photo(photoId: string) {
    return (await this.db.query<{ visiteId: string; storageKey: string; checksum: string }>(
      `SELECT photo.visite_id AS "visiteId", photo.storage_key AS "storageKey", photo.checksum_sha256 AS checksum
       FROM visite_photos photo JOIN visite_rapports rapport ON rapport.cle = photo.cle WHERE photo.id = $1`, [photoId])).rows[0] ?? null;
  }

  async recordPhotoView(userId: string, visitId: string, photoId: string): Promise<void> {
    await this.db.transaction((client) => this.audit(client, userId, 'FIELD_PHOTO_VIEWED', visitId, { photoId }));
  }

  /** Validation creates the impact record. An existing record for the period is never replaced. */
  async validate(userId: string, visitId: string, revision: number): Promise<{ impactId: string }> {
    return this.db.transaction(async (client) => {
      await this.lockForDecision(client, userId, visitId, revision, ['TRANSMISE']);
      const impact = (await client.query<{ id: string }>(
        `INSERT INTO suivis_impact (entreprise_id, financement_id, periode, chiffre_affaires, nombre_employes, emplois_femmes, emplois_crees, production_locale, commentaire, created_by)
         SELECT financement.entreprise_id, financement.id, rapport.periode, rapport.chiffre_affaires, rapport.nombre_employes, rapport.emplois_femmes, rapport.emplois_crees,
           rapport.production_locale, rapport.commentaire, rapport.transmis_par
         FROM visites_terrain visite JOIN financements financement ON financement.id = visite.financement_id
         JOIN visite_rapports rapport ON rapport.visite_id = visite.id AND rapport.revision = visite.revision
         WHERE visite.id = $1 ON CONFLICT (financement_id, periode) WHERE financement_id IS NOT NULL DO NOTHING RETURNING id`, [visitId])).rows[0];
      if (!impact) throw new ConflictException('Un suivi d’impact existe déjà pour ce financement et cette période');
      await client.query(`UPDATE visites_terrain SET statut = 'VALIDEE', impact_id = $2, decide_par = $3, decide_at = NOW() WHERE id = $1`, [visitId, impact.id, userId]);
      await this.audit(client, userId, 'FIELD_REPORT_VALIDATED', visitId, { revision, impactId: impact.id });
      return { impactId: impact.id };
    });
  }

  async close(userId: string, visitId: string, revision: number, motif: string, statut: 'A_CORRIGER' | 'ANNULEE'): Promise<void> {
    await this.db.transaction(async (client) => {
      await this.lockForDecision(client, userId, visitId, revision, statut === 'A_CORRIGER' ? ['TRANSMISE'] : ['PLANIFIEE', 'TRANSMISE', 'A_CORRIGER']);
      await client.query('UPDATE visites_terrain SET statut = $2, motif = $3, decide_par = $4, decide_at = NOW() WHERE id = $1', [visitId, statut, motif.trim(), userId]);
      await this.audit(client, userId, statut === 'ANNULEE' ? 'FIELD_VISIT_CANCELLED' : 'FIELD_REPORT_RETURNED', visitId, { revision, motif: motif.trim() });
    });
  }

  private async lockForDecision(client: PoolClient, userId: string, visitId: string, revision: number, allowed: string[]) {
    const visit = await this.lock(client, visitId);
    if (visit.agentId === userId) throw new ConflictException('L’agent de la visite ne peut pas décider de son propre rapport');
    if (!allowed.includes(visit.statut) || visit.revision !== revision) throw new ConflictException('La visite a changé : rechargez la page avant de décider');
  }

  private async lockOpen(client: PoolClient, agentId: string, visitId: string): Promise<void> {
    const visit = await this.lock(client, visitId);
    if (visit.agentId !== agentId) throw new NotFoundException('Visite introuvable');
    if (['VALIDEE', 'ANNULEE'].includes(visit.statut)) throw new ConflictException('Cette visite est terminée : elle n’accepte plus de photo');
  }

  private async lock(client: PoolClient, visitId: string): Promise<LockedVisit> {
    const visit = (await client.query<LockedVisit>(
      'SELECT statut, revision, agent_id AS "agentId", financement_id AS "financementId" FROM visites_terrain WHERE id = $1 FOR UPDATE', [visitId])).rows[0];
    if (!visit) throw new NotFoundException('Visite introuvable');
    return visit;
  }

  private async audit(client: PoolClient, userId: string, action: string, visitId: string, values: object) {
    await client.query(`INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1, $2, 'VISITE_TERRAIN', $3, $4)`,
      [userId, action, visitId, JSON.stringify(values)]);
  }
}

const IS_AGENT = `EXISTS (SELECT 1 FROM utilisateur_roles lien JOIN roles role ON role.id = lien.role_id WHERE lien.utilisateur_id = utilisateur.id AND role.code = 'AGENT_FODIP')`;

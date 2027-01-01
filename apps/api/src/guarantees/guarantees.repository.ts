import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { addMoney, compareMoney } from '../money';
import { engagedAmountSql } from '../programs/engaged-amount';
import { guaranteedAmount } from './coverage';
import { ProposeGuaranteeDto } from './dto/guarantee.dto';

interface GuaranteeRow {
  id: string; statut: string; programmeId: string; montantGaranti: string; proposeePar: string; liberationDemandeePar: string | null;
}
interface ApplicationRow { entrepriseId: string; programmeId: string; montantApprouve: string }

/** Applications approved by the committee in a guarantee programme: the human decision comes first. */
const APPROVED = `FROM dossiers_financement dossier
  JOIN programmes_fodip programme ON programme.id = dossier.programme_id AND programme.type_produit = 'GARANTIE'
  JOIN entreprises entreprise ON entreprise.id = dossier.entreprise_id
  JOIN LATERAL (
    SELECT decision, montant_approuve FROM decisions_comite WHERE dossier_id = dossier.id ORDER BY date_decision DESC LIMIT 1
  ) decision ON decision.decision = 'APPROUVE' AND decision.montant_approuve > 0
  WHERE dossier.statut = 'APPROUVE' AND NOT EXISTS (SELECT 1 FROM financements WHERE dossier_id = dossier.id)`;

const CLAIMS = `COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id', appel.id, 'referenceBanque', appel.reference_banque, 'dateDefaut', appel.date_defaut::TEXT, 'statut', appel.statut,
    'montantReclame', appel.montant_reclame::TEXT, 'montantAccepte', appel.montant_accepte::TEXT,
    'motif', appel.motif, 'motifDecision', appel.motif_decision,
    'operations', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', operation.id, 'type', operation.type_operation, 'montant', operation.montant::TEXT, 'reference', operation.reference,
      'dateOperation', operation.date_operation::TEXT, 'statut', operation.statut) ORDER BY operation.saisie_at)
      FROM garantie_operations operation WHERE operation.appel_id = appel.id), '[]'::jsonb)) ORDER BY appel.declare_at)
  FROM garantie_appels appel WHERE appel.garantie_id = garantie.id), '[]'::jsonb) AS appels`;

@Injectable()
export class GuaranteesRepository {
  constructor(private readonly db: DatabaseService) {}

  async overview() {
    const [items, applications, banks, totals] = await Promise.all([
      this.db.query(`
        SELECT garantie.id, garantie.numero_garantie AS "numeroGarantie", garantie.statut,
          dossier.numero_dossier AS "numeroDossier", entreprise.raison_sociale AS "raisonSociale",
          programme.nom AS programme, banque.raison_sociale AS banque,
          garantie.montant_pret AS "montantPret", garantie.quotite_pct AS "quotitePct",
          garantie.montant_garanti AS "montantGaranti", garantie.montant_prime AS "montantPrime",
          garantie.source_reference AS "sourceReference", garantie.date_effet::TEXT AS "dateEffet",
          garantie.date_echeance::TEXT AS "dateEcheance",
          ${CLAIMS},
          garantie.date_echeance < CURRENT_DATE AND garantie.statut = 'ENGAGEE' AS echue,
          maker.email AS "proposeePar", checker.email AS "decideePar", garantie.motif_decision AS "motifDecision",
          requester.email AS "liberationDemandeePar", garantie.liberation_motif AS "liberationMotif",
          releaser.email AS "libereePar"
        FROM garanties garantie
        JOIN dossiers_financement dossier ON dossier.id = garantie.dossier_id
        JOIN programmes_fodip programme ON programme.id = garantie.programme_id
        JOIN entreprises entreprise ON entreprise.id = garantie.entreprise_id
        JOIN partenaires_bancaires banque ON banque.id = garantie.partenaire_bancaire_id
        JOIN utilisateurs maker ON maker.id = garantie.proposee_par
        LEFT JOIN utilisateurs checker ON checker.id = garantie.decidee_par
        LEFT JOIN utilisateurs requester ON requester.id = garantie.liberation_demandee_par
        LEFT JOIN utilisateurs releaser ON releaser.id = garantie.liberee_par
        ORDER BY garantie.proposee_at DESC LIMIT 200`),
      this.db.query(`
        SELECT dossier.id, dossier.numero_dossier AS "numeroDossier", entreprise.raison_sociale AS "raisonSociale",
          programme.nom AS programme, decision.montant_approuve AS "montantApprouve"
        ${APPROVED} AND NOT EXISTS (
          SELECT 1 FROM garanties WHERE dossier_id = dossier.id AND statut NOT IN ('REFUSEE', 'LIBEREE'))
        ORDER BY dossier.numero_dossier LIMIT 200`),
      this.db.query('SELECT id, raison_sociale AS nom FROM partenaires_bancaires WHERE actif = TRUE ORDER BY raison_sociale'),
      this.db.query(`
        SELECT COUNT(*) FILTER (WHERE statut = 'PROPOSEE')::INT AS proposees,
          COUNT(*) FILTER (WHERE statut IN ('ENGAGEE', 'LIBERATION_DEMANDEE'))::INT AS engagees,
          COALESCE(SUM(montant_garanti) FILTER (WHERE statut IN ('ENGAGEE', 'LIBERATION_DEMANDEE')), 0) AS "montantEngage"
        FROM garanties`),
    ]);
    return { items: items.rows, dossiers: applications.rows, banques: banks.rows, synthese: totals.rows[0] };
  }

  /** A partner bank only sees its own guarantees, without the FODIP accounts that handled them. */
  async listForBank(bankId: string) {
    const items = await this.db.query(`
      SELECT garantie.id, garantie.numero_garantie AS "numeroGarantie", garantie.statut,
        dossier.numero_dossier AS "numeroDossier", entreprise.raison_sociale AS "raisonSociale",
        programme.nom AS programme, banque.raison_sociale AS banque,
        garantie.montant_pret AS "montantPret", garantie.quotite_pct AS "quotitePct",
        garantie.montant_garanti AS "montantGaranti", garantie.montant_prime AS "montantPrime",
        garantie.source_reference AS "sourceReference", garantie.date_effet::TEXT AS "dateEffet",
        garantie.date_echeance::TEXT AS "dateEcheance", ${CLAIMS},
        garantie.date_echeance < CURRENT_DATE AND garantie.statut = 'ENGAGEE' AS echue
      FROM garanties garantie
      JOIN dossiers_financement dossier ON dossier.id = garantie.dossier_id
      JOIN programmes_fodip programme ON programme.id = garantie.programme_id
      JOIN entreprises entreprise ON entreprise.id = garantie.entreprise_id
      JOIN partenaires_bancaires banque ON banque.id = garantie.partenaire_bancaire_id
      WHERE garantie.partenaire_bancaire_id = $1 AND garantie.statut NOT IN ('PROPOSEE', 'REFUSEE')
      ORDER BY garantie.proposee_at DESC LIMIT 200`, [bankId]);
    return { items: items.rows };
  }

  async propose(actorId: string, dto: ProposeGuaranteeDto) {
    if (dto.dateEcheance <= dto.dateEffet) throw new BadRequestException('L’échéance doit suivre la date d’effet');
    const montantGaranti = guaranteedAmount(dto.montantPret, dto.quotitePct);
    if (compareMoney(montantGaranti, 0) <= 0) throw new BadRequestException('Le montant garanti est nul');
    try {
      await this.db.transaction(async (client) => {
        await client.query('SELECT 1 FROM dossiers_financement WHERE id = $1 FOR UPDATE', [dto.dossierId]);
        const application = (await client.query<ApplicationRow>(`
          SELECT dossier.entreprise_id AS "entrepriseId", dossier.programme_id AS "programmeId",
            decision.montant_approuve AS "montantApprouve" ${APPROVED} AND dossier.id = $1`, [dto.dossierId])).rows[0];
        if (!application) throw new ConflictException('Ce dossier n’est pas approuvé par le comité dans un programme de garantie');
        if (compareMoney(dto.montantPret, application.montantApprouve) > 0) {
          throw new ConflictException('Le prêt garanti dépasse le montant approuvé par le comité');
        }
        const bank = await client.query('SELECT 1 FROM partenaires_bancaires WHERE id = $1 AND actif = TRUE', [dto.banqueId]);
        if (!bank.rows[0]) throw new BadRequestException('Banque partenaire inconnue ou inactive');
        const inserted = await client.query<{ id: string }>(`
          INSERT INTO garanties (
            numero_garantie, dossier_id, programme_id, entreprise_id, partenaire_bancaire_id, montant_pret,
            quotite_pct, montant_garanti, montant_prime, source_reference, date_effet, date_echeance, proposee_par
          ) VALUES ('GAR-' || EXTRACT(YEAR FROM NOW())::INT || '-' || LPAD(nextval('garantie_numero_seq')::TEXT, 6, '0'),
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [
          dto.dossierId, application.programmeId, application.entrepriseId, dto.banqueId, dto.montantPret,
          dto.quotitePct, montantGaranti, dto.montantPrime ?? null, dto.sourceReference.trim(), dto.dateEffet, dto.dateEcheance, actorId,
        ]);
        await this.audit(client, actorId, 'GUARANTEE_PROPOSED', inserted.rows[0].id, { ...dto, montantGaranti });
      });
    } catch (error) {
      if ((error as { code?: string })?.code === '23505') throw new ConflictException('Ce dossier a déjà une garantie en cours');
      throw error;
    }
    return this.overview();
  }

  async engage(actorId: string, id: string, motif: string) {
    await this.db.transaction(async (client) => {
      const guarantee = await this.lock(client, id, 'PROPOSEE', 'Seule une garantie proposée peut être engagée');
      if (guarantee.proposeePar === actorId) throw new ConflictException('L’engagement doit être décidé par un second acteur Direction');
      // Same programme lock as financings: two decisions cannot both take the last balance.
      const envelope = (await client.query<{ enveloppe: string | null }>(
        'SELECT enveloppe_totale AS enveloppe FROM programmes_fodip WHERE id = $1 FOR NO KEY UPDATE', [guarantee.programmeId],
      )).rows[0].enveloppe;
      if (envelope != null) {
        const engaged = await client.query<{ total: string }>(`SELECT ${engagedAmountSql('$1')} AS total`, [guarantee.programmeId]);
        if (compareMoney(addMoney(engaged.rows[0].total, guarantee.montantGaranti), envelope) > 0) {
          throw new ConflictException('Enveloppe du programme insuffisante pour cette garantie');
        }
      }
      await client.query(
        `UPDATE garanties SET statut = 'ENGAGEE', decidee_par = $2, decidee_at = NOW(), motif_decision = $3 WHERE id = $1`, [id, actorId, motif],
      );
      await this.audit(client, actorId, 'GUARANTEE_ENGAGED', id, { motif, montantGaranti: guarantee.montantGaranti });
    });
    return this.overview();
  }

  async refuse(actorId: string, id: string, motif: string) {
    await this.db.transaction(async (client) => {
      await this.lock(client, id, 'PROPOSEE', 'Seule une garantie proposée peut être refusée');
      await client.query(
        `UPDATE garanties SET statut = 'REFUSEE', decidee_par = $2, decidee_at = NOW(), motif_decision = $3 WHERE id = $1`, [id, actorId, motif],
      );
      await this.audit(client, actorId, 'GUARANTEE_REFUSED', id, { motif });
    });
    return this.overview();
  }

  async requestRelease(actorId: string, id: string, motif: string) {
    await this.db.transaction(async (client) => {
      await this.lock(client, id, 'ENGAGEE', 'Seule une garantie engagée peut être libérée');
      const pending = await client.query(`
        SELECT 1 FROM garantie_appels appel WHERE appel.garantie_id = $1 AND (
          appel.statut = 'DECLARE'
          OR EXISTS (SELECT 1 FROM garantie_operations WHERE appel_id = appel.id AND statut = 'A_VALIDER')
          OR appel.montant_accepte > (SELECT COALESCE(SUM(montant), 0) FROM garantie_operations
            WHERE appel_id = appel.id AND type_operation = 'INDEMNISATION' AND statut = 'VALIDEE')
        ) LIMIT 1`, [id]);
      if (pending.rows[0]) throw new ConflictException('Un appel est à décider, à contrôler ou à indemniser avant la libération');
      await client.query(
        `UPDATE garanties SET statut = 'LIBERATION_DEMANDEE', liberation_demandee_par = $2, liberation_motif = $3 WHERE id = $1`, [id, actorId, motif],
      );
      await this.audit(client, actorId, 'GUARANTEE_RELEASE_REQUESTED', id, { motif });
    });
    return this.overview();
  }

  /** Until the second person confirms, the amount stays engaged. */
  async decideRelease(actorId: string, id: string, accepted: boolean) {
    await this.db.transaction(async (client) => {
      const guarantee = await this.lock(client, id, 'LIBERATION_DEMANDEE', 'Aucune libération n’est demandée pour cette garantie');
      if (accepted && guarantee.liberationDemandeePar === actorId) {
        throw new ConflictException('La libération doit être confirmée par un second acteur Direction');
      }
      await client.query(accepted
        ? `UPDATE garanties SET statut = 'LIBEREE', liberee_par = $2, liberee_at = NOW() WHERE id = $1`
        : `UPDATE garanties SET statut = 'ENGAGEE', liberation_demandee_par = NULL, liberation_motif = NULL WHERE id = $1 AND $2::UUID IS NOT NULL`,
      [id, actorId]);
      await this.audit(client, actorId, accepted ? 'GUARANTEE_RELEASED' : 'GUARANTEE_RELEASE_CANCELLED', id, { montantGaranti: guarantee.montantGaranti });
    });
    return this.overview();
  }

  private async lock(client: PoolClient, id: string, statut: string, message: string): Promise<GuaranteeRow> {
    const row = (await client.query<GuaranteeRow>(`
      SELECT id, statut, programme_id AS "programmeId", montant_garanti AS "montantGaranti",
        proposee_par AS "proposeePar", liberation_demandee_par AS "liberationDemandeePar"
      FROM garanties WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!row) throw new NotFoundException('Garantie introuvable');
    if (row.statut !== statut) throw new ConflictException(message);
    return row;
  }

  private async audit(client: PoolClient, actorId: string, action: string, id: string, values: unknown) {
    await client.query(
      `INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1,$2,'GARANTIE',$3,$4::jsonb)`,
      [actorId, action, id, JSON.stringify(values)],
    );
  }
}

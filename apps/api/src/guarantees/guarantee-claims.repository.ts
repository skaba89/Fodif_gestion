import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { addMoney, compareMoney } from '../money';
import { AcceptClaimDto, DeclareClaimDto, RecordGuaranteeOperationDto } from './dto/guarantee.dto';

interface GuaranteeRow { statut: string; montantGaranti: string; dateEffet: string; dateEcheance: string; today: string }
interface ClaimRow { garantieId: string; statut: string; montantReclame: string; montantAccepte: string | null; declarePar: string }

/** Every write locks the guarantee first, so its claims, indemnities and recoveries are counted one at a time. */
@Injectable()
export class GuaranteeClaimsRepository {
  constructor(private readonly db: DatabaseService) {}

  /** `bankId` limits a partner bank to its own guarantees; null for the Direction. */
  async declare(actorId: string, guaranteeId: string, dto: DeclareClaimDto, bankId: string | null): Promise<void> {
    await this.write('Cet appel existe déjà pour cette garantie', async (client) => {
      const guarantee = await this.lockGuarantee(client, guaranteeId, bankId);
      if (guarantee.statut !== 'ENGAGEE') throw new ConflictException('Seule une garantie engagée peut être appelée');
      if (dto.dateDefaut < guarantee.dateEffet || dto.dateDefaut > guarantee.dateEcheance) {
        throw new BadRequestException('Le défaut est hors de la période de garantie');
      }
      if (dto.dateDefaut > guarantee.today) throw new BadRequestException('Le défaut ne peut pas être dans le futur');
      if (compareMoney(dto.montantReclame, guarantee.montantGaranti) > 0) {
        throw new BadRequestException('Le montant réclamé dépasse le montant garanti');
      }
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO garantie_appels (garantie_id, reference_banque, date_defaut, montant_reclame, motif, declare_par)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [guaranteeId, dto.referenceBanque.trim(), dto.dateDefaut, dto.montantReclame, dto.motif.trim(), actorId],
      );
      await this.audit(client, actorId, 'GUARANTEE_CLAIM_DECLARED', guaranteeId, { appelId: inserted.rows[0].id, ...dto });
    });
  }

  async accept(actorId: string, claimId: string, dto: AcceptClaimDto): Promise<void> {
    await this.write('Décision impossible', async (client) => {
      const { claim, guarantee } = await this.lockClaim(client, claimId);
      this.assertDecidable(claim, actorId);
      if (compareMoney(dto.montantAccepte, claim.montantReclame) > 0) throw new BadRequestException('Le montant accepté dépasse le montant réclamé');
      const accepted = await this.sum(client, `SELECT COALESCE(SUM(montant_accepte), 0) AS total FROM garantie_appels WHERE garantie_id = $1`, claim.garantieId);
      if (compareMoney(addMoney(accepted, dto.montantAccepte), guarantee.montantGaranti) > 0) {
        throw new ConflictException('Le total des appels acceptés dépasserait le montant garanti');
      }
      await client.query(
        `UPDATE garantie_appels SET statut = 'ACCEPTE', montant_accepte = $3, decide_par = $2, decide_at = NOW(), motif_decision = $4 WHERE id = $1`,
        [claimId, actorId, dto.montantAccepte, dto.motif.trim()],
      );
      await this.audit(client, actorId, 'GUARANTEE_CLAIM_ACCEPTED', claim.garantieId, { appelId: claimId, ...dto });
    });
  }

  async reject(actorId: string, claimId: string, motif: string): Promise<void> {
    await this.write('Décision impossible', async (client) => {
      const { claim } = await this.lockClaim(client, claimId);
      this.assertDecidable(claim, actorId);
      await client.query(
        `UPDATE garantie_appels SET statut = 'REJETE', decide_par = $2, decide_at = NOW(), motif_decision = $3 WHERE id = $1`, [claimId, actorId, motif],
      );
      await this.audit(client, actorId, 'GUARANTEE_CLAIM_REJECTED', claim.garantieId, { appelId: claimId, motif });
    });
  }

  /** Pending entries count as well: two of them must not exceed the limit once both are validated. */
  async record(actorId: string, claimId: string, dto: RecordGuaranteeOperationDto): Promise<void> {
    await this.write('Cette référence est déjà enregistrée pour cet appel', async (client) => {
      const { claim, guarantee } = await this.lockClaim(client, claimId);
      if (claim.statut !== 'ACCEPTE' || claim.montantAccepte === null) throw new ConflictException('L’appel doit d’abord être accepté');
      if (guarantee.statut !== 'ENGAGEE' && dto.type === 'INDEMNISATION') throw new ConflictException('La garantie n’est plus engagée');
      if (dto.dateOperation > guarantee.today) throw new BadRequestException('L’opération ne peut pas être dans le futur');
      const used = await this.sum(client,
        `SELECT COALESCE(SUM(montant), 0) AS total FROM garantie_operations WHERE appel_id = $1 AND type_operation = '${dto.type === 'INDEMNISATION' ? 'INDEMNISATION' : 'RECOUVREMENT'}' AND statut <> 'REJETEE'`, claimId);
      const limit = dto.type === 'INDEMNISATION' ? claim.montantAccepte : await this.sum(client,
        `SELECT COALESCE(SUM(montant), 0) AS total FROM garantie_operations WHERE appel_id = $1 AND type_operation = 'INDEMNISATION' AND statut = 'VALIDEE'`, claimId);
      if (compareMoney(addMoney(used, dto.montant), limit) > 0) {
        throw new ConflictException(dto.type === 'INDEMNISATION'
          ? 'Le total des indemnités dépasserait le montant accepté' : 'Le total recouvré dépasserait les indemnités versées');
      }
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO garantie_operations (appel_id, type_operation, montant, date_operation, reference, saisie_par)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [claimId, dto.type, dto.montant, dto.dateOperation, dto.reference.trim(), actorId],
      );
      await this.audit(client, actorId, 'GUARANTEE_OPERATION_RECORDED', claim.garantieId, { operationId: inserted.rows[0].id, appelId: claimId, ...dto });
    });
  }

  async control(actorId: string, operationId: string, accepted: boolean): Promise<void> {
    await this.write('Contrôle impossible', async (client) => {
      const claimId = (await client.query<{ appelId: string }>('SELECT appel_id AS "appelId" FROM garantie_operations WHERE id = $1', [operationId])).rows[0]?.appelId;
      if (!claimId) throw new NotFoundException('Opération introuvable');
      const { claim } = await this.lockClaim(client, claimId);
      const operation = (await client.query<{ statut: string; saisiePar: string }>(
        'SELECT statut, saisie_par AS "saisiePar" FROM garantie_operations WHERE id = $1 FOR UPDATE', [operationId],
      )).rows[0];
      if (operation.statut !== 'A_VALIDER') throw new ConflictException('Cette opération a déjà été contrôlée');
      if (accepted && operation.saisiePar === actorId) throw new ConflictException('La validation doit être réalisée par un second acteur Direction');
      await client.query(`UPDATE garantie_operations SET statut = $3, controle_par = $2, controle_at = NOW() WHERE id = $1`,
        [operationId, actorId, accepted ? 'VALIDEE' : 'REJETEE']);
      await this.audit(client, actorId, accepted ? 'GUARANTEE_OPERATION_VALIDATED' : 'GUARANTEE_OPERATION_REJECTED', claim.garantieId, { operationId });
    });
  }

  private assertDecidable(claim: ClaimRow, actorId: string): void {
    if (claim.statut !== 'DECLARE') throw new ConflictException('Cet appel a déjà été décidé');
    if (claim.declarePar === actorId) throw new ConflictException('La décision doit être prise par une autre personne que le déclarant');
  }

  private async write(duplicate: string, action: (client: PoolClient) => Promise<void>): Promise<void> {
    try {
      await this.db.transaction(action);
    } catch (error) {
      if ((error as { code?: string })?.code === '23505') throw new ConflictException(duplicate);
      throw error;
    }
  }

  private async lockGuarantee(client: PoolClient, id: string, bankId: string | null): Promise<GuaranteeRow> {
    const row = (await client.query<GuaranteeRow>(
      `SELECT statut, montant_garanti AS "montantGaranti", date_effet::TEXT AS "dateEffet", date_echeance::TEXT AS "dateEcheance",
        CURRENT_DATE::TEXT AS today
       FROM garanties WHERE id = $1 AND ($2::UUID IS NULL OR partenaire_bancaire_id = $2) FOR UPDATE`, [id, bankId],
    )).rows[0];
    if (!row) throw new NotFoundException('Garantie introuvable');
    return row;
  }

  private async lockClaim(client: PoolClient, claimId: string): Promise<{ claim: ClaimRow; guarantee: GuaranteeRow }> {
    const guaranteeId = (await client.query<{ id: string }>('SELECT garantie_id AS id FROM garantie_appels WHERE id = $1', [claimId])).rows[0]?.id;
    if (!guaranteeId) throw new NotFoundException('Appel introuvable');
    const guarantee = await this.lockGuarantee(client, guaranteeId, null);
    const claim = (await client.query<ClaimRow>(
      `SELECT garantie_id AS "garantieId", statut, montant_reclame AS "montantReclame", montant_accepte AS "montantAccepte", declare_par AS "declarePar"
       FROM garantie_appels WHERE id = $1`, [claimId],
    )).rows[0];
    return { claim, guarantee };
  }

  private async sum(client: PoolClient, sql: string, id: string): Promise<string> {
    return (await client.query<{ total: string }>(sql, [id])).rows[0].total;
  }

  private async audit(client: PoolClient, actorId: string, action: string, guaranteeId: string, values: unknown) {
    await client.query(
      `INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, new_values) VALUES ($1,$2,'GARANTIE',$3,$4::jsonb)`,
      [actorId, action, guaranteeId, JSON.stringify(values)],
    );
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { addMoney, compareMoney } from '../money';
import { CreateBankLineDto } from './dto/bank-line.dto';

interface LineRow { id: string; statut: string; montant: string; preparedBy: string }

@Injectable()
export class BankLinesRepository {
  constructor(private readonly db: DatabaseService) {}

  async list(programId: string) {
    const program = await this.db.query('SELECT 1 FROM programmes_fodip WHERE id = $1', [programId]);
    if (!program.rows[0]) throw new NotFoundException('Programme introuvable');
    const [lines, banks] = await Promise.all([
      this.db.query(`
        SELECT ligne.id, ligne.partenaire_bancaire_id AS "partenaireBancaireId", banque.raison_sociale AS banque,
          ligne.reference_convention AS "referenceConvention", ligne.source_reference AS "sourceReference",
          ligne.montant, ligne.effective_from::text AS "effectiveFrom", ligne.effective_to::text AS "effectiveTo",
          ligne.statut, preparer.email AS "preparedByEmail", approver.email AS "approvedByEmail",
          ligne.approved_at AS "approvedAt"
        FROM programme_lignes_bancaires ligne
        JOIN partenaires_bancaires banque ON banque.id = ligne.partenaire_bancaire_id
        JOIN utilisateurs preparer ON preparer.id = ligne.prepared_by
        LEFT JOIN utilisateurs approver ON approver.id = ligne.approved_by
        WHERE ligne.programme_id = $1
        ORDER BY ligne.created_at DESC
      `, [programId]),
      this.db.query('SELECT id, raison_sociale AS nom FROM partenaires_bancaires WHERE actif = TRUE ORDER BY raison_sociale'),
    ]);
    return { items: lines.rows, banques: banks.rows };
  }

  async create(actorId: string, programId: string, dto: CreateBankLineDto) {
    if (dto.effectiveTo && dto.effectiveTo < dto.effectiveFrom) {
      throw new BadRequestException('La date de fin ne peut pas précéder la date de début');
    }
    try {
      await this.db.transaction(async (client) => {
        await this.lockProgram(client, programId);
        const bank = await client.query('SELECT 1 FROM partenaires_bancaires WHERE id = $1 AND actif = TRUE', [dto.partenaireBancaireId]);
        if (!bank.rows[0]) throw new BadRequestException('Banque partenaire inconnue ou inactive');
        const inserted = await client.query<{ id: string }>(`
          INSERT INTO programme_lignes_bancaires (
            programme_id, partenaire_bancaire_id, reference_convention, source_reference,
            montant, effective_from, effective_to, prepared_by
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id
        `, [
          programId, dto.partenaireBancaireId, dto.referenceConvention.trim(), dto.sourceReference.trim(),
          dto.montant, dto.effectiveFrom, dto.effectiveTo ?? null, actorId,
        ]);
        await this.audit(client, actorId, 'PROGRAM_BANK_LINE_CREATED', inserted.rows[0].id, { programmeId: programId, ...dto });
      });
    } catch (error) {
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException('Cette convention existe déjà pour cette banque et ce programme');
      }
      throw error;
    }
    return this.list(programId);
  }

  async approve(actorId: string, programId: string, lineId: string) {
    await this.db.transaction(async (client) => {
      // The programme lock serializes validations, so two lines cannot both take the last balance.
      const envelope = await this.lockProgram(client, programId);
      const line = await this.lockLine(client, programId, lineId);
      if (line.statut !== 'BROUILLON') throw new ConflictException('Seule une ligne en brouillon peut être validée');
      if (line.preparedBy === actorId) {
        throw new ConflictException('La validation doit être réalisée par un second acteur Direction');
      }
      if (envelope != null) {
        const validated = await client.query<{ total: string }>(`
          SELECT COALESCE(SUM(montant), 0) AS total FROM programme_lignes_bancaires
          WHERE programme_id = $1 AND statut = 'VALIDEE'
        `, [programId]);
        if (compareMoney(addMoney(validated.rows[0].total, line.montant), envelope) > 0) {
          throw new ConflictException('Le total des lignes bancaires dépasserait l’enveloppe du programme');
        }
      }
      await client.query(`
        UPDATE programme_lignes_bancaires SET statut = 'VALIDEE', approved_by = $2, approved_at = NOW() WHERE id = $1
      `, [lineId, actorId]);
      await this.audit(client, actorId, 'PROGRAM_BANK_LINE_APPROVED', lineId, { programmeId: programId, montant: line.montant });
    });
    return this.list(programId);
  }

  async archive(actorId: string, programId: string, lineId: string) {
    await this.db.transaction(async (client) => {
      await this.lockProgram(client, programId);
      const line = await this.lockLine(client, programId, lineId);
      if (line.statut === 'ARCHIVEE') throw new ConflictException('Cette ligne est déjà archivée');
      await client.query(`
        UPDATE programme_lignes_bancaires SET statut = 'ARCHIVEE', archived_by = $2, archived_at = NOW() WHERE id = $1
      `, [lineId, actorId]);
      await this.audit(client, actorId, 'PROGRAM_BANK_LINE_ARCHIVED', lineId, { programmeId: programId, statutPrecedent: line.statut });
    });
    return this.list(programId);
  }

  private async lockProgram(client: PoolClient, programId: string): Promise<string | null> {
    const program = await client.query<{ enveloppe: string | null }>(
      'SELECT enveloppe_totale AS enveloppe FROM programmes_fodip WHERE id = $1 FOR NO KEY UPDATE', [programId],
    );
    if (!program.rows[0]) throw new NotFoundException('Programme introuvable');
    return program.rows[0].enveloppe;
  }

  private async lockLine(client: PoolClient, programId: string, lineId: string): Promise<LineRow> {
    const line = await client.query<LineRow>(`
      SELECT id, statut, montant, prepared_by AS "preparedBy"
      FROM programme_lignes_bancaires WHERE id = $1 AND programme_id = $2 FOR UPDATE
    `, [lineId, programId]);
    if (!line.rows[0]) throw new NotFoundException('Ligne bancaire introuvable');
    return line.rows[0];
  }

  private async audit(client: PoolClient, actorId: string, action: string, lineId: string, values: unknown) {
    await client.query(`
      INSERT INTO audit_logs (utilisateur_id, action, entity_type, entity_id, old_values, new_values)
      VALUES ($1,$2,'programme_ligne_bancaire',$3,NULL,$4::jsonb)
    `, [actorId, action, lineId, JSON.stringify(values)]);
  }
}

import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AgentApplicationsService } from '../agent-applications/agent-applications.service';
import { AuthenticatedUser } from '../auth/auth-user.interface';
import { ClamAvService } from './clamav.service';
import { AnalysisJob, AnalysisOutcome, DocumentAnalysisRepository } from './document-analysis.repository';
import { normalizeFieldValue, readFields } from './document-fields';
import { DocumentStorageService } from './document-storage.service';
import { ReviewFieldDto } from './dto/review-field.dto';
import { readDocumentText } from './document-text';

/** Reading aid for the agent. It never changes the document status, the company or the application. */
@Injectable()
export class DocumentAnalysisService {
  private readonly logger = new Logger(DocumentAnalysisService.name);
  private draining: Promise<void> | null = null;

  constructor(
    private readonly analyses: DocumentAnalysisRepository,
    private readonly storage: DocumentStorageService,
    private readonly clamav: ClamAvService,
    private readonly applications: AgentApplicationsService,
  ) {}

  async request(user: AuthenticatedUser, documentId: string) {
    await this.assertInWorkload(user, documentId);
    const outcome = await this.analyses.request(documentId, user.sub);
    if (outcome === 'NOT_FOUND') throw new NotFoundException('Document introuvable');
    if (outcome === 'SUPERSEDED') throw new ConflictException('Ce document a été remplacé par une version plus récente');
    void this.drain();
    return this.latest(documentId);
  }

  /** Reading also restarts the queue: a job left by a stopped instance is taken over. */
  async get(user: AuthenticatedUser, documentId: string) {
    await this.assertInWorkload(user, documentId);
    void this.drain();
    return this.latest(documentId);
  }

  async review(user: AuthenticatedUser, documentId: string, fieldId: string, dto: ReviewFieldDto) {
    await this.assertInWorkload(user, documentId);
    const field = await this.analyses.field(documentId, fieldId);
    if (!field) throw new NotFoundException('Champ introuvable');
    const motif = dto.motif?.trim() || null;
    if (dto.decision !== 'CONFIRME' && (motif?.length ?? 0) < 3) throw new BadRequestException('Un motif est obligatoire pour corriger ou rejeter une valeur');
    if (dto.decision === 'CONFIRME' && !field.formatValide) throw new BadRequestException('Cette valeur n’a pas le format attendu : corrigez-la ou rejetez-la');
    if (dto.decision === 'CONFIRME' && field.lecture === 'OCR' && normalizeFieldValue(field.code, dto.valeur ?? '') !== field.valeur) {
      throw new BadRequestException('Valeur lue sur un scan : saisissez ce qui est écrit sur le document. Si c’est différent, corrigez la valeur');
    }
    const valeur = dto.decision === 'REJETE' ? null
      : dto.decision === 'CONFIRME' ? field.valeur : normalizeFieldValue(field.code, dto.valeur ?? '');
    if (dto.decision === 'CORRIGE' && !valeur) throw new BadRequestException('La valeur corrigée n’a pas le format attendu');
    await this.analyses.review(documentId, fieldId, user.sub, { decision: dto.decision, valeur, motif });
    return this.latest(documentId);
  }

  /** One document at a time per instance. */
  drain(): Promise<void> {
    this.draining ??= this.runAll()
      .catch((error: unknown) => this.logger.error(`document_analysis queue stopped: ${error instanceof Error ? error.name : 'unknown'}`))
      .finally(() => { this.draining = null; });
    return this.draining;
  }

  /** Same boundary as the application itself: an agent reads only the files of their own workload. */
  private async assertInWorkload(user: AuthenticatedUser, documentId: string) {
    const dossierId = await this.analyses.applicationOf(documentId);
    if (!dossierId) throw new NotFoundException('Document introuvable');
    await this.applications.get(user, dossierId);
  }

  private async latest(documentId: string) {
    const result = await this.analyses.latest(documentId);
    if (!result) throw new NotFoundException('Document introuvable');
    return result;
  }

  private async runAll() {
    for (let job = await this.analyses.claim(); job; job = await this.analyses.claim()) {
      const outcome = await this.analyse(job);
      await this.analyses.finish(job.id, outcome);
      // Neither the file name, nor the text, nor a value is logged.
      this.logger.log(`document_analysis id=${job.id} outcome=${outcome.motif ?? 'TERMINEE'} pages=${outcome.pages ?? 0}`);
    }
  }

  private async analyse(job: AnalysisJob): Promise<AnalysisOutcome> {
    const manual = (motif: string, antivirus: AnalysisOutcome['antivirus'] = null, pages: number | null = null): AnalysisOutcome => ({ motif, antivirus, pages, champs: [] });
    let buffer: Buffer;
    try {
      buffer = (await this.storage.download(job.storageKey)).buffer;
    } catch {
      return manual('STOCKAGE_INDISPONIBLE');
    }
    if (createHash('sha256').update(buffer).digest('hex') !== job.checksumSha256) return manual('INTEGRITE');

    // Checked again at reading time: virus signatures are newer than at upload time.
    let antivirus: AnalysisOutcome['antivirus'];
    try {
      const scan = await this.clamav.scan(buffer);
      antivirus = !scan.scanned ? 'NON_CONTROLE' : scan.infected ? 'INFECTE' : 'SAIN';
    } catch {
      return manual('ANTIVIRUS_INDISPONIBLE');
    }
    if (antivirus === 'INFECTE') return manual('FICHIER_INFECTE', antivirus);

    const text = await readDocumentText(buffer);
    if ('failure' in text) return manual(text.failure, antivirus);
    if (!text.pages.some((page) => page.trim())) return manual('SCAN_SANS_TEXTE', antivirus, text.pages.length);
    return { motif: null, antivirus, pages: text.pages.length, champs: readFields(job.typeDocument, text.pages, job, text.scans) };
  }
}

/** Document reading against real PostgreSQL and real object storage, with synthetic PDFs. */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AgentApplicationsRepository } from '../../src/agent-applications/agent-applications.repository';
import { AgentApplicationsService } from '../../src/agent-applications/agent-applications.service';
import { AuthenticatedUser } from '../../src/auth/auth-user.interface';
import { ClamAvService } from '../../src/documents/clamav.service';
import { DocumentAnalysisRepository } from '../../src/documents/document-analysis.repository';
import { DocumentAnalysisService } from '../../src/documents/document-analysis.service';
import { DocumentsRepository } from '../../src/documents/documents.repository';
import { DocumentsService } from '../../src/documents/documents.service';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { syntheticPdf } from '../synthetic-pdf';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';
import { seedEditableDossier, seedUser } from './support/fixtures';
import { corruptStoredObject, IntegrationStorage, startIntegrationStorage } from './support/storage';

interface Field { id: string; lecture: string; confiance: string; code: string; valeur: string | null; coherence: string; revues: { decision: string; valeur: string | null }[] }
interface Analysis { id: string; statut: string; motif: string | null; antivirus: string | null; champs: Field[] }

describe('Document analysis (real PostgreSQL + real S3)', () => {
  let integrationDb: IntegrationDatabase;
  let integrationStorage: IntegrationStorage;
  let repository: DocumentAnalysisRepository;
  let documents: DocumentsService;
  let analyses: DocumentAnalysisService;
  let agent: string;
  let user: AuthenticatedUser;
  let dossier: { entrepriseId: string; dossierId: string };
  const scan = jest.fn();

  beforeAll(async () => {
    [integrationDb, integrationStorage] = await Promise.all([startIntegrationDatabase(), startIntegrationStorage()]);
    repository = new DocumentAnalysisRepository(integrationDb.db);
    const applications = new AgentApplicationsService(new AgentApplicationsRepository(integrationDb.db));
    documents = new DocumentsService(new DocumentsRepository(integrationDb.db), integrationStorage.storage, new ClamAvService({ get: () => undefined } as never), applications);
    analyses = new DocumentAnalysisService(repository, integrationStorage.storage, { scan } as unknown as ClamAvService, applications);
  }, 180_000);

  afterAll(async () => { await Promise.all([integrationDb.stop(), integrationStorage.stop()]); });

  beforeEach(async () => {
    await Promise.all([integrationDb.reset(), integrationStorage.reset()]);
    scan.mockReset().mockResolvedValue({ scanned: true, infected: false });
    agent = (await seedUser(integrationDb.pool)).id;
    user = { sub: agent, email: 'agent@fodip.test', roles: ['AGENT_FODIP'], permissions: [] };
    dossier = await seedEditableDossier(integrationDb.pool, { statut: 'COMPLEMENT_REQUIS' });
    await integrationDb.pool.query('UPDATE dossiers_financement SET agent_responsable_id = $2 WHERE id = $1', [dossier.dossierId, agent]);
    await integrationDb.pool.query(`UPDATE entreprises SET nif = '123456789' WHERE id = $1`, [dossier.entrepriseId]);
  });

  async function upload(buffer: Buffer, type = 'NIF', mimetype = 'application/pdf') {
    const pme = { sub: agent, email: 'pme@fodip.test', roles: ['PME'], permissions: [], entrepriseId: dossier.entrepriseId };
    const file = { buffer, size: buffer.length, mimetype, originalname: 'piece' } as Express.Multer.File;
    return (await documents.uploadOwn(pme, dossier.dossierId, type, file))!.id as string;
  }
  async function analyse(documentId: string): Promise<Analysis> {
    await analyses.request(user, documentId);
    await analyses.drain();
    return (await repository.latest(documentId))!.analyse as Analysis;
  }

  it('reads the fields, leaves the document status alone and keeps the review history', async () => {
    const id = await upload(syntheticPdf([['NIF : 123 456 780']]));
    const analysis = await analyse(id);
    expect(analysis).toMatchObject({ statut: 'TERMINEE', motif: null, antivirus: 'SAIN' });
    const nif = analysis.champs.find((field) => field.code === 'NIF')!;
    const rccm = analysis.champs.find((field) => field.code === 'RCCM')!;
    expect(nif).toMatchObject({ valeur: '123456780', coherence: 'DIFFERENT', revues: [] });

    await expect(analyses.review(user, id, rccm.id, { decision: 'CONFIRME' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(analyses.review(user, id, nif.id, { decision: 'CORRIGE', valeur: '12', motif: 'Faute' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(analyses.review(user, id, nif.id, { decision: 'REJETE' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(analyses.review(user, await upload(syntheticPdf([['x']]), 'AUTRE'), nif.id, { decision: 'CONFIRME' })).rejects.toBeInstanceOf(NotFoundException);
    await analyses.review(user, id, nif.id, { decision: 'CONFIRME' });
    const reviewed = (await analyses.review(user, id, nif.id, { decision: 'CORRIGE', valeur: '123 456 789', motif: 'Erreur de lecture' })).analyse as Analysis;
    expect(reviewed.champs.find((field) => field.code === 'NIF')).toMatchObject({
      valeur: '123456780', revues: [{ decision: 'CORRIGE', valeur: '123456789' }, { decision: 'CONFIRME', valeur: '123456780' }],
    });

    expect((await integrationDb.pool.query('SELECT statut_verification FROM dossier_documents WHERE id = $1', [id])).rows[0].statut_verification).toBe('A_VERIFIER');
    for (const sql of [`UPDATE document_champs SET valeur = 'x'`, 'DELETE FROM document_champ_revues']) {
      await expect(integrationDb.pool.query(sql)).rejects.toMatchObject({ code: '23514' });
    }
    const audit = await integrationDb.pool.query(`SELECT new_values::text AS valeurs FROM audit_logs WHERE action IN ('DOCUMENT_ANALYSIS_REQUESTED', 'DOCUMENT_FIELD_REVIEWED')`);
    expect(audit.rows).toHaveLength(3);
    expect(JSON.stringify(audit.rows)).not.toMatch(/123456/);
  });

  it('sends everything it cannot read to a person, with the reason', async () => {
    expect(await analyse(await upload(syntheticPdf([[]])))).toMatchObject({ statut: 'MANUELLE', motif: 'SCAN_SANS_TEXTE', champs: [] });
    expect(await analyse(await upload(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'AUTRE', 'image/jpeg'))).toMatchObject({ motif: 'ILLISIBLE' });
    expect(await analyse(await upload(Buffer.from('%PDF-1.7 invalide'), 'GARANTIE'))).toMatchObject({ motif: 'ILLISIBLE' });

    const id = await upload(syntheticPdf([['NIF : 123 456 789']]), 'RCCM');
    scan.mockResolvedValueOnce({ scanned: true, infected: true, signature: 'Synthetic' });
    expect(await analyse(id)).toMatchObject({ motif: 'FICHIER_INFECTE', antivirus: 'INFECTE', champs: [] });
    scan.mockRejectedValueOnce(new Error('down'));
    expect(await analyse(id)).toMatchObject({ motif: 'ANTIVIRUS_INDISPONIBLE', champs: [] });
    const key = (await integrationDb.pool.query('SELECT storage_key FROM dossier_documents WHERE id = $1', [id])).rows[0].storage_key;
    await corruptStoredObject(integrationStorage.client, integrationStorage.bucket, key, Buffer.from('%PDF-1.7 autre contenu'));
    expect(await analyse(id)).toMatchObject({ motif: 'INTEGRITE', champs: [] });
  }, 60_000);

  it('makes the agent type a value recognised on a scan before confirming it', async () => {
    const scanned = readFileSync(path.join(__dirname, '../fixtures/scan-net.png'));
    const id = await upload(scanned, 'NIF', 'image/png');
    const analysis = await analyse(id);
    expect(analysis).toMatchObject({ statut: 'TERMINEE', motif: null });
    const nif = analysis.champs.find((field) => field.code === 'NIF')!;
    expect(nif).toMatchObject({ valeur: '987654321', lecture: 'OCR', confiance: 'MOYENNE' });
    await expect(analyses.review(user, id, nif.id, { decision: 'CONFIRME' })).rejects.toThrow(/saisissez/);
    await expect(analyses.review(user, id, nif.id, { decision: 'CONFIRME', valeur: '987 654 322' })).rejects.toThrow(/saisissez/);
    await expect(analyses.review(user, id, nif.id, { decision: 'CONFIRME', valeur: '987 654 321' })).resolves.toBeDefined();
    await expect(integrationDb.pool.query(
      `INSERT INTO document_champs (analyse_id, code, valeur, page, confiance, format_valide, coherence, lecture) VALUES ($1, 'X', '1', 1, 'ELEVEE', TRUE, 'NON_COMPARABLE', 'OCR')`, [analysis.id],
    )).rejects.toMatchObject({ code: '23514' });
  }, 60_000);

  it('blocks a file found infected after its upload until a real clean check', async () => {
    const id = await upload(syntheticPdf([['NIF : 123 456 789']]));
    await expect(documents.downloadForReview(user, id)).resolves.toMatchObject({ contentType: 'application/pdf' });
    scan.mockResolvedValueOnce({ scanned: true, infected: true, signature: 'Synthetic' });
    await analyse(id);
    const blocked = async () => {
      await expect(documents.downloadForReview(user, id)).rejects.toThrow(/bloqué/);
      await expect(documents.verify(user, id, 'VALIDE')).rejects.toThrow(/bloqué/);
    };
    await blocked();
    scan.mockRejectedValueOnce(new Error('down'));
    await analyse(id);
    await blocked();
    scan.mockResolvedValueOnce({ scanned: false });
    await analyse(id);
    await blocked();
    const audit = await integrationDb.pool.query(`SELECT COUNT(*)::int AS n FROM audit_logs WHERE action = 'DOCUMENT_BLOCKED_INFECTED' AND entity_id = $1`, [id]);
    expect(audit.rows[0].n).toBe(6);
    await analyse(id);
    await expect(documents.downloadForReview(user, id)).resolves.toMatchObject({ contentType: 'application/pdf' });
  }, 60_000);

  it('runs one analysis per document, gives a job to one instance only and takes over an abandoned one', async () => {
    const id = await upload(syntheticPdf([['NIF : 123 456 789']]));
    await Promise.all([repository.request(id, agent), repository.request(id, agent)]);
    const claims = await Promise.all([repository.claim(), repository.claim()]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await repository.claim()).toBeNull();
    await integrationDb.pool.query(`UPDATE document_analyses SET demarree_at = NOW() - INTERVAL '6 minutes'`);
    await analyses.drain();
    expect((await repository.latest(id))!.analyse).toMatchObject({ statut: 'TERMINEE' });
    expect((await integrationDb.pool.query('SELECT COUNT(*)::INT AS total FROM document_analyses')).rows[0].total).toBe(1);
  });

  it('refuses a replaced or unknown document', async () => {
    const old = await upload(syntheticPdf([['NIF : 1']]));
    await upload(syntheticPdf([['NIF : 2']]));
    await expect(analyses.request(user, old)).rejects.toBeInstanceOf(ConflictException);
    await expect(analyses.get(user, '00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps another agent out of a document of an assigned application', async () => {
    const id = await upload(syntheticPdf([['NIF : 123 456 789']]));
    const nif = (await analyse(id)).champs.find((field) => field.code === 'NIF')!;
    const other = { ...user, sub: (await seedUser(integrationDb.pool)).id };
    await expect(analyses.get(other, id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(analyses.request(other, id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(analyses.review(other, id, nif.id, { decision: 'CONFIRME' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});

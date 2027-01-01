import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type APIRequestContext, type APIResponse, type BrowserContext, expect, test } from '@playwright/test';

/**
 * One synthetic application followed from its deposit to the audit trail, by seven accounts. The screens of each step
 * have their own tests: here the data itself is followed, and each step is also tried by someone who may not do it,
 * twice at once, or in the wrong order. One login per account; see playwright.config.ts for the login budget.
 */
const PROGRAMME = '40000000-0000-4000-8000-000000000001';
const fixture = (name: string) => readFileSync(path.resolve(__dirname, '../../api/test/fixtures', name));
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function ok<T = Record<string, unknown>>(response: Promise<APIResponse>, step: string): Promise<T> {
  const answer = await response;
  const text = await answer.text();
  expect(answer.ok(), `${step}: ${answer.status()} ${text.slice(0, 300)}`).toBeTruthy();
  return (text ? JSON.parse(text) : undefined) as T;
}

async function refused(response: Promise<APIResponse>, status: number, step: string) {
  expect((await response).status(), step).toBe(status);
}

test('one application goes from deposit to audit, with each refusal, repeat and race on the way', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const sessions: BrowserContext[] = [];
  const session = async (email: string): Promise<APIRequestContext> => {
    const context = await browser.newContext({ baseURL, extraHTTPHeaders: { origin: new URL(baseURL!).origin } });
    sessions.push(context);
    await ok(context.request.post('/api/session/login', { data: { email, password: 'FodipDemo2026!' } }), `login ${email}`);
    return context.request;
  };

  try {
    const company = await session('qualification-pme@fodip.local');
    const agent = await session('qualification-agent@fodip.local');
    const committee = await session('qualification-comite@fodip.local');
    const direction = await session('qualification-direction@fodip.local');
    const secondDirection = await session('direction@fodip.local');
    const bank = await session('qualification-partenaire@fodip.local');
    const auditor = await session('qualification-auditeur@fodip.local');

    // 1. The company deposits its application with one document.
    const application = await ok<{ id: string }>(company.post('/api/pme/dossiers', { data: {
      programmeId: PROGRAMME, montantDemande: 120_000_000, objetFinancement: `Parcours complet synthétique ${Date.now()}`, nombreEmploisPrevus: 5,
    } }), 'draft');
    const dossier = `/api/agent/dossiers/${application.id}`;
    await ok(company.post(`/api/pme/dossiers/${application.id}/documents`, { multipart: {
      typeDocument: 'NIF', file: { name: 'scan.png', mimeType: 'image/png', buffer: fixture('scan-net.png') },
    } }), 'document');
    await refused(company.post(`/api/pme/dossiers/${application.id}/documents`, { multipart: {
      typeDocument: 'NIF', file: { name: 'faux.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ pas un PDF') },
    } }), 400, 'a disguised file');
    await ok(company.post(`/api/pme/dossiers/${application.id}/submit`), 'submission');
    expect((await company.post(`/api/pme/dossiers/${application.id}/submit`)).status(), 'second submission').toBeGreaterThanOrEqual(400);

    // 2. The agent reads the document, decides each value, scores and hands over. Nothing is ready before the score.
    await ok(agent.post(`${dossier}/claim`), 'claim');
    const { documents } = await ok<{ documents: { id: string }[] }>(agent.get(dossier), 'agent file');
    const analysis = `/api/agent/documents/${documents[0].id}/analysis`;
    await ok(agent.post(analysis), 'reading');
    type Reading = { statut?: string; champs?: { id: string; valeur: string | null; revue?: unknown }[] } & Record<string, unknown>;
    await expect.poll(async () => JSON.stringify(await ok<Reading>(agent.get(analysis), 'reading state')), { timeout: 60_000 }).toMatch(/"(TERMINEE|TERMINE|ECHEC)"/);
    const reading = await ok<Reading>(agent.get(analysis), 'reading result');
    expect(JSON.stringify(reading), 'the reading ended').not.toContain('"ECHEC"');
    await ok(agent.post(`/api/agent/documents/${documents[0].id}/verify`, { data: { statut: 'VALIDE', commentaire: 'Pièce relue' } }), 'verification');
    await refused(agent.post(`${dossier}/review`, { data: { statut: 'PRET_COMITE', commentaire: 'Trop tôt' } }), 409, 'committee without a score');
    const { modele: { criteres } } = await ok<{ modele: { criteres: { code: string }[] } }>(agent.get(`/api/agent/scoring/${application.id}`), 'criteria');
    await ok(agent.put(`/api/agent/scoring/${application.id}`, { data: { criteres: criteres.map(({ code }) => ({ code, scoreObtenu: 80, commentaire: 'Note synthétique', provenance: 'PIECE' })) } }), 'score');
    await refused(committee.post(`/api/comite/dossiers/${application.id}/decision`, { data: { decision: 'APPROUVE', montantApprouve: 1, dureeMois: 12 } }), 409, 'decision before the hand-over');
    await ok(agent.post(`${dossier}/review`, { data: { statut: 'PRET_COMITE', commentaire: 'Dossier complet' } }), 'hand-over');

    // 3. A person decides; two decisions at once leave one.
    const decide = () => committee.post(`/api/comite/dossiers/${application.id}/decision`, { data: {
      decision: 'APPROUVE', montantApprouve: 120_000_000, tauxInteret: 7.5, dureeMois: 12, commentaire: 'Décision humaine motivée',
    } });
    expect((await Promise.all([decide(), decide()])).filter((answer) => answer.ok())).toHaveLength(1);

    // 4. Direction creates the loan and names its bank. A guarantee is another product: this loan cannot carry one.
    const eligible = await ok<{ items: { id: string }[]; banques: { id: string; raisonSociale: string }[] }>(direction.get('/api/direction/financements/eligibles'), 'eligible');
    expect(eligible.items.map(({ id }) => id)).toContain(application.id);
    const partner = (await ok<{ items: { banque: string }[] }>(bank.get('/api/partenaire/garanties'), 'bank guarantees')).items[0].banque;
    const banqueId = eligible.banques.find(({ raisonSociale }) => raisonSociale === partner)!.id;
    const loan = { dateSignature: day(-40), dateDebut: day(-40) };
    await refused(direction.post('/api/direction/garanties', { data: {
      dossierId: application.id, banqueId, montantPret: 1000, quotitePct: 50, sourceReference: 'Essai synthétique', dateEffet: day(), dateEcheance: day(300),
    } }), 409, 'a guarantee on a direct loan');
    await refused(direction.post(`/api/direction/financements/applications/${application.id}`, { data: { ...loan, banqueId: randomUUID() } }), 400, 'an unknown bank');
    type Financing = { id: string; installments: { id: string; montantTotalDu: number }[]; disbursements: { id: string; statut: string }[] };
    const financing = await ok<Financing>(direction.post(`/api/direction/financements/applications/${application.id}`, { data: { ...loan, banqueId } }), 'financing');
    const managed = `/api/direction/financements/${financing.id}`;

    // 5. The disbursement needs two people; the bank declares a repayment, sent twice with the same key.
    const planned = await ok<Financing>(direction.post(`${managed}/decaissements`, { data: { montant: 1_000_000.25, datePrevue: day(-30) } }), 'planned disbursement');
    const disbursementId = planned.disbursements[0].id;
    const execution = { data: { dateEffective: day(-30), referenceBancaire: `DEC-${financing.id.slice(0, 8)}` } };
    await refused(direction.post(`${managed}/decaissements/${disbursementId}/execute`, execution), 403, 'the same person confirms');
    await ok(secondDirection.post(`${managed}/decaissements/${disbursementId}/execute`, execution), 'confirmed disbursement');
    const repayment = {
      headers: { 'idempotency-key': randomUUID() },
      data: { echeanceId: financing.installments[0].id, montant: 500_000.1, datePaiement: day(-5), referencePaiement: `REM-${financing.id.slice(0, 8)}`, moyenPaiement: 'VIREMENT' },
    };
    const sendRepayment = () => bank.post(`/api/partenaire/financements/${financing.id}/remboursements`, repayment);
    await Promise.all([sendRepayment(), sendRepayment()]);
    await ok(sendRepayment(), 'repeated repayment');

    // 6. A fictitious statement: whoever imports it cannot integrate it. Both lines then match, once each.
    const reference = `REL-${financing.id.slice(0, 8)}`;
    const statement = await ok<{ id: string }>(direction.post('/api/direction/rapprochements/imports', { data: {
      banqueId, nomFichier: `${reference}.csv`,
      contenu: ['reference;date_operation;date_valeur;sens;montant;libelle', `${reference}-1;${day(-30)};;DEBIT;1000000,25;Fictif`, `${reference}-2;${day(-5)};;CREDIT;500000,10;Fictif`].join('\n'),
    } }), 'statement');
    await refused(direction.post(`/api/direction/rapprochements/imports/${statement.id}/integrate`), 409, 'the same person controls');
    await ok(secondDirection.post(`/api/direction/rapprochements/imports/${statement.id}/integrate`), 'integration');
    type Overview = { items: { id: string; referenceExterne: string; statut: string }[]; candidates: { id: string; operationType: string; numeroFinancement: string }[] };
    const overview = () => ok<Overview>(direction.get('/api/direction/rapprochements?limite=100'), 'movements');
    const before = await overview();
    const movement = (suffix: number, from = before) => from.items.find(({ referenceExterne }) => referenceExterne === `${reference}-${suffix}`)!;
    const match = (suffix: number, operationType: string, operationId: string) => direction.post(`/api/direction/rapprochements/${movement(suffix).id}/rapprocher`, { data: { operationType, operationId } });
    const full = await ok<Financing & { numeroFinancement: string }>(direction.get(managed), 'financing state');
    const totals = await ok<{ items: { id: string }[] }>(direction.get('/api/direction/financements?limite=100'), 'totals');
    expect(totals.items.filter(({ id }) => id === financing.id)).toEqual([expect.objectContaining({ montantDecaisse: 1_000_000.25, montantRembourse: 500_000.1 })]);
    await refused(match(2, 'DECAISSEMENT', disbursementId), 400, 'a credit against a disbursement');
    await ok(match(1, 'DECAISSEMENT', disbursementId), 'matched disbursement');
    await refused(match(1, 'DECAISSEMENT', disbursementId), 409, 'matched twice');
    const repayments = before.candidates.filter((item) => item.operationType === 'REMBOURSEMENT' && item.numeroFinancement === full.numeroFinancement);
    expect(repayments, 'one repayment despite three sendings').toHaveLength(1);
    await ok(match(2, 'REMBOURSEMENT', repayments[0].id), 'matched repayment');
    const after = await overview();
    expect([1, 2].map((suffix) => movement(suffix, after).statut)).toEqual(['RAPPROCHE', 'RAPPROCHE']);

    // 7. A visit with a photo; its figures count only once Direction accepts them.
    const agentId = (await ok<{ sub: string }>(agent.get('/api/session/me'), 'agent identity')).sub;
    const visitPurpose = `Visite ${reference}`;
    const visit = await ok<{ id: string }>(direction.post('/api/direction/visites', { data: { financementId: financing.id, agentId, datePrevue: day(), objet: visitPurpose } }), 'visit');
    const key = randomUUID();
    const report = { data: { cle: key, revision: 0, dateVisite: day(), periode: day(-1), consentement: true, nombreEmployes: 23, emploisCrees: 5, preuveEmploi: 'CONSTAT', photos: 1, accordPhotos: true } };
    await refused(agent.post(`/api/agent/visites/${visit.id}/report`, report), 400, 'a report before its photo');
    await ok(agent.post(`/api/agent/visites/${visit.id}/photos`, { multipart: { cle: key, numero: '1', file: { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: fixture('photo-telephone.jpg') } } }), 'photo');
    await Promise.all([1, 2].map(() => ok(agent.post(`/api/agent/visites/${visit.id}/report`, report), 'report')));
    expect((await ok<{ impact: unknown[] }>(direction.get(managed), 'before acceptance')).impact).toEqual([]);
    await ok(direction.post(`/api/direction/visites/${visit.id}/validate`, { data: { revision: 1 } }), 'accepted visit');
    expect((await ok<{ impact: unknown[] }>(direction.get(managed), 'after acceptance')).impact).toEqual([expect.objectContaining({ nombreEmployes: 23, emploisCrees: 5 })]);

    // 8. The auditor finds who did what, and can change nothing.
    const trail = JSON.stringify(await ok(auditor.get(`/api/auditeur/dossiers/${application.id}`), 'audit trail'));
    for (const actor of ['qualification-pme@', 'qualification-agent@', 'qualification-comite@', 'qualification-direction@']) expect(trail).toContain(actor);
    expect(trail).toContain('CREATE_FINANCING');
    await refused(auditor.post(`${managed}/decaissements`, { data: { montant: 1, datePrevue: day() } }), 403, 'an auditor writes');
    await refused(company.get(managed), 403, 'the company opens the Direction file');
  } finally {
    await Promise.all(sessions.map((context) => context.close()));
  }
});

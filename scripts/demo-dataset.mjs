// Fills a local, disposable demonstration with one fictitious agro-industrial file, through the same routes and
// accounts as the screens: every right, double control and audit entry is the product's own. Amounts, names and steps
// never change; dates follow the day it runs. It writes nothing when its file already exists. See docs/58.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = new URL(process.env.DEMO_URL ?? 'http://localhost:3000');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Jeu fictif : seulement sur cette machine (localhost).');
const PASSWORD = process.env.DEMO_PASSWORD ?? 'FodipDemo2026!'; // Public password of the local seeds, refused in production.
const PROGRAMME = '40000000-0000-4000-8000-000000000001';
const GUARANTEED_APPLICATION = '60000000-0000-4000-8000-000000000092'; // Seed 006: approved for a guarantee, not for a loan.
const TITLE = 'Séchage de mangues, dossier fictif';
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const here = path.dirname(fileURLToPath(import.meta.url));
const scan = ['../apps/api/test/fixtures/scan-net.png', 'scan-net.png'].map((name) => {
  try { return readFileSync(path.join(here, name)); } catch { return null; }
}).find(Boolean);
if (!scan) throw new Error('scan-net.png introuvable à côté du script.');

async function session(email) {
  let cookie = '';
  const call = async (method, route, body, headers = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(new URL(route, base), {
      method,
      headers: { origin: base.origin, ...(cookie && { cookie }), ...(body && !form && { 'content-type': 'application/json' }), ...headers },
      body: form ? body : body && JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${email} ${method} ${route} : ${response.status} ${text.slice(0, 300)}`);
    const cookies = response.headers.getSetCookie().map((value) => value.split(';')[0]);
    if (cookies.length) cookie = cookies.join('; ');
    return text ? JSON.parse(text) : undefined;
  };
  await call('POST', '/api/session/login', { email, password: PASSWORD });
  return { get: (route) => call('GET', route), post: (route, body, headers) => call('POST', route, body, headers), put: (route, body) => call('PUT', route, body) };
}

const config = await (await fetch(new URL('/api/config', base))).json();
if (!config.demoMode) throw new Error('Le mode démonstration n’est pas actif (DEMO_MODE). Rien n’a été écrit.');

const company = await session('qualification-pme@fodip.local');
const mine = await company.get('/api/pme/dossiers');
if (JSON.stringify(mine).includes(TITLE)) {
  console.log('Le dossier fictif existe déjà : rien à faire.');
  process.exit(0);
}
const agent = await session('qualification-agent@fodip.local');
const committee = await session('qualification-comite@fodip.local');
const direction = await session('qualification-direction@fodip.local');
const secondDirection = await session('direction@fodip.local');
const bank = await session('qualification-partenaire@fodip.local');
const auditor = await session('qualification-auditeur@fodip.local');

const upload = (fields, file, name, type) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append('file', new Blob([file], { type }), name);
  return form;
};

/** Deposited by the company, taken by the agent, its scanned document read on this machine (no generative AI). */
async function applicationReadByAgent(objet, montant) {
  const { id } = await company.post('/api/pme/dossiers', { programmeId: PROGRAMME, montantDemande: montant, objetFinancement: objet, nombreEmploisPrevus: 12 });
  await company.post(`/api/pme/dossiers/${id}/documents`, upload({ typeDocument: 'NIF' }, scan, 'piece-fictive.png', 'image/png'));
  await company.post(`/api/pme/dossiers/${id}/submit`);
  await agent.post(`/api/agent/dossiers/${id}/claim`);
  const [document] = (await agent.get(`/api/agent/dossiers/${id}`)).documents;
  const route = `/api/agent/documents/${document.id}/analysis`;
  await agent.post(route);
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const text = JSON.stringify(await agent.get(route));
    if (text.includes('"ECHEC"')) throw new Error(`Lecture de la pièce impossible : ${text.slice(0, 300)}`);
    if (/"TERMINEE?"/.test(text)) return { id, documentId: document.id };
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
  }
  throw new Error('La lecture de la pièce n’a pas abouti en une minute.');
}

// 1. A file that goes to the end.
const loan = await applicationReadByAgent(TITLE, 120_000_000);
await agent.post(`/api/agent/documents/${loan.documentId}/verify`, { statut: 'VALIDE', commentaire: 'Pièce fictive relue' });
const { modele } = await agent.get(`/api/agent/scoring/${loan.id}`);
await agent.put(`/api/agent/scoring/${loan.id}`, { criteres: modele.criteres.map(({ code }) => ({ code, scoreObtenu: 75, commentaire: 'Note fictive', provenance: 'PIECE' })) });
await agent.post(`/api/agent/dossiers/${loan.id}/review`, { statut: 'PRET_COMITE', commentaire: 'Dossier fictif complet' });
await committee.post(`/api/comite/dossiers/${loan.id}/decision`, {
  decision: 'APPROUVE', montantApprouve: 100_000_000, tauxInteret: 7.5, dureeMois: 12,
  commentaire: 'Montant réduit : l’apport de l’entreprise couvre une partie du séchoir. Décision fictive.',
});
const partner = (await bank.get('/api/partenaire/garanties')).items[0].banque;
const { banques } = await direction.get('/api/direction/financements/eligibles');
const banqueId = banques?.find(({ raisonSociale }) => raisonSociale === partner)?.id;
if (!banqueId) throw new Error('Aucune banque proposée au financement : cette version ne contient pas encore la PR #272.');
const financing = await direction.post(`/api/direction/financements/applications/${loan.id}`, { dateSignature: day(-40), dateDebut: day(-40), banqueId });
const managed = `/api/direction/financements/${financing.id}`;
const reference = `DEMO-${financing.id.slice(0, 8)}`;
const [disbursement] = (await direction.post(`${managed}/decaissements`, { montant: 60_000_000, datePrevue: day(-30) })).disbursements;
await secondDirection.post(`${managed}/decaissements/${disbursement.id}/execute`, { dateEffective: day(-30), referenceBancaire: `${reference}-DEC` });
await bank.post(`/api/partenaire/financements/${financing.id}/remboursements`, {
  echeanceId: financing.installments[0].id, montant: 5_000_000, datePaiement: day(-5), referencePaiement: `${reference}-REM`, moyenPaiement: 'VIREMENT',
}, { 'idempotency-key': randomUUID() });

// 2. A fictitious statement. The disbursement is matched; the repayment is left for the presenter.
const statement = await direction.post('/api/direction/rapprochements/imports', {
  banqueId, nomFichier: `${reference}.csv`,
  contenu: ['reference;date_operation;date_valeur;sens;montant;libelle', `${reference}-1;${day(-30)};;DEBIT;60000000;Versement fictif`, `${reference}-2;${day(-5)};;CREDIT;5000000;Remboursement fictif`].join('\n'),
});
await secondDirection.post(`/api/direction/rapprochements/imports/${statement.id}/integrate`);
const movements = await direction.get('/api/direction/rapprochements?limite=100');
await direction.post(`/api/direction/rapprochements/${movements.items.find(({ referenceExterne }) => referenceExterne === `${reference}-1`).id}/rapprocher`, { operationType: 'DECAISSEMENT', operationId: disbursement.id });

// 3. A visit accepted by the Direction, whose figures then count.
const { sub: agentId } = await agent.get('/api/session/me');
const visit = await direction.post('/api/direction/visites', { financementId: financing.id, agentId, datePrevue: day(), objet: `Atelier de séchage (fictif) ${reference}` });
await agent.post(`/api/agent/visites/${visit.id}/report`, {
  cle: randomUUID(), revision: 0, dateVisite: day(), periode: day(-1), consentement: true, nombreEmployes: 23, emploisCrees: 5, preuveEmploi: 'CONSTAT', photos: 0, accordPhotos: false,
});
await direction.post(`/api/direction/visites/${visit.id}/validate`, { revision: 1 });

// 4. Left open for the presenter: values to check by hand, and a guarantee waiting for its second person.
const open = await applicationReadByAgent('Conditionnement de jus, dossier fictif à instruire', 80_000_000);
await direction.post('/api/direction/garanties', {
  dossierId: GUARANTEED_APPLICATION, banqueId, montantPret: 50_000_000, quotitePct: 50, sourceReference: `Convention fictive ${reference}`, dateEffet: day(), dateEcheance: day(300),
});

const trail = JSON.stringify(await auditor.get(`/api/auditeur/dossiers/${loan.id}`));
if (!trail.includes('CREATE_FINANCING')) throw new Error('La trace d’audit du dossier est incomplète.');
console.log(`Jeu fictif prêt sur ${base.origin}
  Comité, décision motivée          /comite/dossiers?vue=HISTORIQUE
  Agent, pièce lue à vérifier       /agent/dossiers/${open.id}
  Direction, prêt                   /direction/financements/${financing.id}
  Direction, garantie à engager     /direction/garanties           (Convention fictive ${reference})
  Direction, ligne à rapprocher     /direction/rapprochements      (${reference}-2)
  Direction, visite validée         /direction/visites
  Auditeur, trace complète          /auditeur/dossiers/${loan.id}`);

// Short business check of one API, run inside its container (also an older image): node - <command> < this file.
// Synthetic accounts of database/seeds only. Prints counts and identifiers, never a name or an amount.
import { createHash } from 'node:crypto';

const base = 'http://localhost:4000/api/v1';
const [command, ...args] = process.argv.slice(2);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function check(condition, message) { if (!condition) throw new Error(message); }

async function call(path, { token, ...options } = {}) {
  const headers = { ...options.headers, ...(token && { authorization: `Bearer ${token}` }) };
  return fetch(base + path, { ...options, headers, signal: AbortSignal.timeout(20_000) });
}
async function json(path, options) {
  const response = await call(path, options);
  check(response.ok, `${options?.method ?? 'GET'} ${path} : HTTP ${response.status}`);
  return response.json();
}
const post = (body, headers) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const login = async (account) => (await json('/auth/login', post({ email: `${account}@fodip.local`, password: 'FodipDemo2026!' }))).accessToken;

async function download(token, id, expected) {
  const response = await call(`/documents/${id}/download`, { token });
  check(response.ok, `téléchargement : HTTP ${response.status}`);
  check(sha256(Buffer.from(await response.arrayBuffer())) === expected, 'pièce téléchargée différente de son empreinte');
}

async function ownDocuments(token) {
  const applications = await json('/applications/me', { token });
  check(applications.length > 0, 'aucun dossier');
  const lists = await Promise.all(applications.map(({ id }) => json(`/documents/applications/${id}`, { token })));
  return { applications, documents: lists.flat() };
}

/** Sends one document; returns the response, so that the caller decides whether a failure is expected. */
async function upload(token, marker) {
  const applications = await json('/applications/me', { token });
  const target = applications.find(({ statut }) => ['BROUILLON', 'COMPLEMENT_REQUIS'].includes(statut));
  check(target, 'aucun dossier ouvert aux pièces');
  // A type not yet present: a second version would also modify the row of the first one.
  const present = new Set((await json(`/documents/applications/${target.id}`, { token })).map(({ typeDocument }) => typeDocument));
  const typeDocument = ['AUTRE', 'RCCM', 'NIF', 'BUSINESS_PLAN'].find((type) => !present.has(type));
  check(typeDocument, 'tous les types de pièces sont déjà présents');
  const form = new FormData();
  form.append('typeDocument', typeDocument);
  form.append('file', new Blob([`%PDF-1.7\n${marker}\n`], { type: 'application/pdf' }), 'verification.pdf');
  return call(`/documents/applications/${target.id}`, { token, method: 'POST', body: form });
}

const commands = {
  /** Waits for a readiness state, then prints how long it took. The process itself must stay alive throughout. */
  async ready(database, objectStorage, seconds) {
    const start = Date.now();
    let last = 'aucune réponse';
    while (Date.now() - start < Number(seconds) * 1000) {
      try {
        const response = await call('/health/ready');
        const { checks } = await response.json();
        last = `HTTP ${response.status} ${JSON.stringify(checks)}`;
        const expectedStatus = database === 'up' && objectStorage === 'up' ? 200 : 503;
        if (response.status === expectedStatus && checks.database === database && checks.objectStorage === objectStorage) {
          check((await call('/health/live')).status === 200, '/health/live ne répond plus 200');
          return console.log(`  état attendu (base ${database}, fichiers ${objectStorage}) après ${Date.now() - start} ms`);
        }
      } catch (error) { last = error.message; }
      await wait(250);
    }
    throw new Error(`état base ${database}, fichiers ${objectStorage} jamais atteint (dernier : ${last})`);
  },

  async read() {
    const pme = await login('pme');
    const { applications, documents } = await ownDocuments(pme);
    check(documents.length > 0, 'aucune pièce à télécharger : lancer scripts/docker-smoke.sh avant');
    for (const { id, checksumSha256 } of documents) await download(pme, id, checksumSha256.trim());
    const direction = await login('direction');
    const { items } = await json('/financings', { token: direction });
    check(items.length > 0, 'aucun financement');
    check((await json(`/financings/${items[0].id}`, { token: direction })).installments.length > 0, 'financement sans échéance');
    console.log(`  connexion, ${applications.length} dossier(s), ${documents.length} pièce(s) téléchargée(s) et conforme(s), ${items.length} financement(s)`);
  },

  async write(marker) {
    const token = await login('pme');
    const response = await upload(token, marker);
    check(response.status === 201, `dépôt d'une pièce : HTTP ${response.status}`);
    const { id, checksumSha256 } = await response.json();
    check(checksumSha256.trim() === sha256(`%PDF-1.7\n${marker}\n`), 'empreinte de la pièce incorrecte');
    await download(token, id, checksumSha256.trim());
    console.log('  une pièce déposée puis relue');
  },

  /** The sign-in happens while everything is up; the token then outlives the outage. */
  async tokens() { console.log(JSON.stringify({ pme: await login('pme'), direction: await login('direction') })); },

  async uploadStatus(token, marker) { console.log((await upload(token, marker)).status); },

  async repayStatus(token, financingId, installmentId, key) {
    const body = { echeanceId: installmentId, montant: 1, datePaiement: '2027-01-01', referencePaiement: key, moyenPaiement: 'VIREMENT' };
    try {
      console.log((await call(`/financings/${financingId}/repayments`, { token, ...post(body, { 'idempotency-key': key }) })).status);
    } catch { console.log('coupure'); }
  },
};

try {
  await commands[command](...args);
} catch (error) {
  console.error(`ÉCHEC ${command} : ${error.message}`);
  process.exit(1);
}

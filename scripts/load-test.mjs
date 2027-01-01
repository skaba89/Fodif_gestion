/**
 * Load on the isolated Docker platform: p50/p95/p99 per route, errors, no pass mark on latency.
 * Reads at 20 people, then 50 and 100 (stopped at the first unhealthy step), then concurrent fictitious repayments.
 * The target is always this machine: nothing can point it at a hosted service.
 */
import { writeFileSync } from 'node:fs';

const BASE = 'http://localhost:4000/api/v1';
// The API allows 300 calls a minute per route and address: a run stays below it on purpose.
const CALLS = 200;
const CONCURRENCY = 20;
const ALONE = 20;
// Heavier steps, both inside one rate-limit minute. A step is skipped once the previous one was unhealthy.
const STEPS = [50, 100];
const STEP_CALLS = 100;
const STOP_P95_MS = 10_000;
const ROUTES = {
  'qualification-agent@fodip.local': ['/agent/applications?vue=A_PRENDRE', '/agent/applications/summary', '/notifications'],
  'qualification-direction@fodip.local': ['/analytics/dashboard', '/analytics/indicators?axe=REGION', '/analytics/indicators/detail?indicateur=REMBOURSE', '/financings', '/risk?emprunteurs=5&perte=50'],
};

async function login(email) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'FodipDemo2026!' }) });
    if (response.ok) return (await response.json()).accessToken;
    if (response.status !== 429) throw new Error(`login: HTTP ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  throw new Error('login: still limited after a minute');
}

const percentile = (sorted, rank) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * rank) - 1)];
const jobs = [];
const alone = new Map();
for (const [email, routes] of Object.entries(ROUTES)) {
  const token = await login(email);
  // One person first: separates a slow query from a saturated machine.
  for (const route of routes) {
    const durations = [];
    for (let call = 0; call < ALONE; call += 1) {
      const begin = performance.now();
      const response = await fetch(`${BASE}${route}`, { headers: { authorization: `Bearer ${token}` } });
      await response.arrayBuffer();
      if (!response.ok) throw new Error(`${route}: HTTP ${response.status}`);
      durations.push(performance.now() - begin);
    }
    alone.set(route, Math.round(percentile(durations.sort((left, right) => left - right), 0.95)));
  }
  for (const route of routes) for (let call = 0; call < CALLS; call += 1) jobs.push({ route, token, call });
}

/** Routes are interleaved, as with several people working at once. */
async function read(concurrency, calls) {
  const queue = jobs.filter((job) => job.call < calls).sort((left, right) => left.call - right.call);
  const samples = new Map();
  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const begin = performance.now();
      let status = 0;
      try {
        const response = await fetch(`${BASE}${job.route}`, { headers: { authorization: `Bearer ${job.token}` } });
        await response.arrayBuffer();
        status = response.status;
      } catch { /* counted as an error below */ }
      const entry = samples.get(job.route) ?? { durations: [], statuses: {} };
      entry.durations.push(performance.now() - begin);
      entry.statuses[status] = (entry.statuses[status] ?? 0) + 1;
      samples.set(job.route, entry);
    }
  }));
  const seconds = (performance.now() - started) / 1000;
  const rows = [...samples].map(([route, { durations, statuses }]) => {
    const sorted = durations.sort((left, right) => left - right);
    const at = (rank) => Math.round(percentile(sorted, rank));
    return { route, appels: sorted.length, erreurs: sorted.length - (statuses[200] ?? 0), statuts: statuses, seulP95Ms: alone.get(route), p50Ms: at(0.5), p95Ms: at(0.95), p99Ms: at(0.99), maxMs: Math.round(sorted.at(-1)) };
  });
  const total = rows.reduce((sum, row) => sum + row.appels, 0);
  return { concurrence: concurrency, appels: total, dureeS: Number(seconds.toFixed(1)), appelsParSeconde: Number((total / seconds).toFixed(1)), routes: rows };
}

/** Every repayment is sent twice at once with one key, then ten people pay the same instalment: nothing may count twice. */
async function write() {
  const token = await login('qualification-direction@fodip.local');
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const json = async (path) => (await fetch(`${BASE}${path}`, { headers })).json();
  const pay = async (loan, echeanceId, montant, key) => {
    const begin = performance.now();
    const response = await fetch(`${BASE}/financings/${loan}/repayments`, {
      method: 'POST', headers: { ...headers, 'idempotency-key': key },
      body: JSON.stringify({ echeanceId, montant, datePaiement: new Date().toISOString().slice(0, 10), referencePaiement: key, moyenPaiement: 'VIREMENT' }),
    });
    await response.arrayBuffer();
    return { status: response.status, duration: performance.now() - begin };
  };
  const targets = [];
  for (let page = 1; targets.length < 21 && page <= 5; page += 1) {
    for (const { id } of (await json(`/financings?page=${page}`)).items) {
      const due = (await json(`/financings/${id}`)).installments.find((item) => Number(item.montantPaye) === 0);
      if (due) targets.push({ loan: id, echeanceId: due.id, due: Number(due.montantTotalDu) });
    }
  }
  const paid = async ({ loan, echeanceId }) => Number((await json(`/financings/${loan}`)).installments.find((item) => item.id === echeanceId).montantPaye);
  const contested = targets.pop();
  const doubles = targets.slice(0, 20);
  const run = Date.now();
  const sent = await Promise.all(doubles.flatMap((target, index) => [0, 1].map(() => pay(target.loan, target.echeanceId, 1000, `CHARGE-${run}-${index}`))));
  const rivals = await Promise.all(Array.from({ length: 10 }, (_, index) => pay(contested.loan, contested.echeanceId, contested.due, `RIVAL-${run}-${index}`)));
  const wrong = (await Promise.all(doubles.map(paid))).filter((amount) => amount !== 1000).length;
  const durations = [...sent, ...rivals].map((item) => item.duration).sort((left, right) => left - right);
  const count = (list) => list.reduce((all, { status }) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {});
  return {
    remboursements: doubles.length, envois: sent.length, statutsDoubles: count(sent), montantsFaux: wrong,
    concurrents: rivals.length, statutsConcurrents: count(rivals), echeanceExacte: (await paid(contested)) === contested.due,
    p95Ms: Math.round(percentile(durations, 0.95)),
  };
}

const base = await read(CONCURRENCY, CALLS);
const steps = [];
await new Promise((resolve) => setTimeout(resolve, 61_000));
for (const concurrency of STEPS) {
  const step = await read(concurrency, STEP_CALLS);
  steps.push(step);
  if (step.routes.some((row) => row.erreurs || row.p95Ms > STOP_P95_MS)) break;
}
const writes = await write();
const report = { date: new Date().toISOString(), sha: process.env.GITHUB_SHA ?? null, ...base, paliers: steps, ecritures: writes };
writeFileSync(process.argv[2] ?? 'load-report.json', `${JSON.stringify(report, null, 2)}\n`);

for (const { concurrence, appels, appelsParSeconde, routes } of [base, ...steps]) {
  console.log(`Charge : ${appels} lectures, ${concurrence} simultanées, ${appelsParSeconde} par seconde\n`);
  console.log('| Route | Appels | Erreurs | Seul, p95 ms | p50 ms | p95 ms | p99 ms | max ms |\n|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const row of routes) console.log(`| \`${row.route}\` | ${row.appels} | ${row.erreurs} | ${row.seulP95Ms} | ${row.p50Ms} | ${row.p95Ms} | ${row.p99Ms} | ${row.maxMs} |`);
  console.log('');
}
if (steps.length < STEPS.length) console.log(`Arrêt avant ${STEPS[steps.length]} utilisateurs : erreurs ou p95 au-delà de ${STOP_P95_MS} ms.\n`);
console.log(`Écritures fictives : ${writes.remboursements} remboursements envoyés deux fois en même temps, ${writes.montantsFaux} montant faux ; ${writes.concurrents} paiements concurrents de la même échéance, solde exact : ${writes.echeanceExacte ? 'oui' : 'NON'} ; p95 ${writes.p95Ms} ms.`);

const failed = [base, ...steps].flatMap((step) => step.routes.filter((row) => row.erreurs).map((row) => [step.concurrence, row.route, row.statuts]));
const unexpected = [writes.statutsDoubles, writes.statutsConcurrents].some((statuses) => Object.keys(statuses).some((status) => !['201', '400', '409'].includes(status)));
if (failed.length || writes.montantsFaux || !writes.echeanceExacte || unexpected || (writes.statutsConcurrents[201] ?? 0) !== 1) {
  console.error(`Erreurs : ${JSON.stringify({ lectures: failed, ecritures: writes })}`);
  process.exit(1);
}

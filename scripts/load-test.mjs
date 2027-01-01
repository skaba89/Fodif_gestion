/**
 * Read load on the isolated Docker platform: p50/p95 per route, errors, no pass mark on latency.
 * The target is always this machine: nothing can point it at a hosted service.
 */
import { writeFileSync } from 'node:fs';

const BASE = 'http://localhost:4000/api/v1';
// The API allows 300 calls a minute per route and address: a run stays below it on purpose.
const CALLS = 200;
const CONCURRENCY = 20;
const ALONE = 20;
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
const queue = [];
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
  for (const route of routes) for (let call = 0; call < CALLS; call += 1) queue.push({ route, token, call });
}
// Routes are interleaved, as with several people working at once.
queue.sort((left, right) => left.call - right.call);

const samples = new Map();
const started = performance.now();
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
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
  return { route, appels: sorted.length, erreurs: sorted.length - (statuses[200] ?? 0), statuts: statuses, seulP95Ms: alone.get(route), p50Ms: Math.round(percentile(sorted, 0.5)), p95Ms: Math.round(percentile(sorted, 0.95)), maxMs: Math.round(sorted.at(-1)) };
});
const total = rows.reduce((sum, row) => sum + row.appels, 0);
const report = { date: new Date().toISOString(), sha: process.env.GITHUB_SHA ?? null, concurrence: CONCURRENCY, appels: total, dureeS: Number(seconds.toFixed(1)), appelsParSeconde: Number((total / seconds).toFixed(1)), routes: rows };
writeFileSync(process.argv[2] ?? 'load-report.json', `${JSON.stringify(report, null, 2)}\n`);

console.log(`Charge : ${total} lectures, ${CONCURRENCY} simultanées, ${report.appelsParSeconde} par seconde\n`);
console.log('| Route | Appels | Erreurs | Seul, p95 ms | p50 ms | p95 ms | max ms |\n|---|---:|---:|---:|---:|---:|---:|');
for (const row of rows) console.log(`| \`${row.route}\` | ${row.appels} | ${row.erreurs} | ${row.seulP95Ms} | ${row.p50Ms} | ${row.p95Ms} | ${row.maxMs} |`);
if (rows.some((row) => row.erreurs)) {
  console.error(`Erreurs : ${JSON.stringify(rows.filter((row) => row.erreurs).map((row) => [row.route, row.statuts]))}`);
  process.exit(1);
}

// Sonde jetable : ouvre une page N fois dans un contexte neuf et décrit les requêtes restées bloquées.
import { firefox } from '@playwright/test';
const [, , path, mode, n] = process.argv;
const browser = await firefox.launch();
const times = []; let hung = 0;
for (let i = 0; i < Number(n); i += 1) {
  const context = await browser.newContext({ serviceWorkers: mode });
  const page = await context.newPage();
  const open = new Map();
  page.on('request', (r) => open.set(r, Date.now()));
  page.on('requestfinished', (r) => open.delete(r));
  page.on('requestfailed', (r) => { open.delete(r); console.log(i, 'failed', r.url(), r.failure()?.errorText); });
  const start = Date.now();
  try { await page.goto(`http://localhost:3000${path}`, { timeout: 8000 }); times.push(Date.now() - start); }
  catch (error) {
    hung += 1;
    const state = await Promise.race([page.evaluate(() => ({ ready: document.readyState, sw: navigator.serviceWorker?.controller?.state ?? null })), new Promise((r) => setTimeout(() => r('evaluate bloqué'), 2000))]).catch((e) => e.message);
    console.log(i, 'BLOQUÉ', error.message.split('\n')[0], JSON.stringify(state), [...open.keys()].map((r) => r.url()));
  }
  await Promise.race([context.close(), new Promise((r) => setTimeout(r, 3000))]);
}
times.sort((a, b) => a - b);
console.log(`RESULTAT ${path} ${mode} essais=${n} bloqués=${hung} médiane=${times[times.length >> 1]}ms max=${times.at(-1)}ms`);
process.exit(0);

import path from 'node:path';
import { connect, createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';

/**
 * A relay placed in front of the site. Closing it is a real outage, for the page and for its service
 * worker alike: Playwright's own offline mode does not reach the worker's requests (see pwa.spec.ts).
 */
class Relay {
  private server?: Server;
  private readonly sockets = new Set<Socket>();
  port = 0;
  constructor(private readonly target: URL) {}

  async start() {
    this.server = createServer((client) => {
      const upstream = connect({ host: this.target.hostname, port: Number(this.target.port || 80) });
      for (const socket of [client, upstream]) {
        this.sockets.add(socket);
        socket.on('error', () => undefined);
        socket.on('close', () => { this.sockets.delete(socket); client.destroy(); upstream.destroy(); });
      }
      client.pipe(upstream).pipe(client);
    });
    await new Promise<void>((resolve, reject) => { this.server!.once('error', reject); this.server!.listen(this.port, '127.0.0.1', resolve); });
    this.port = (this.server.address() as AddressInfo).port;
  }

  async cut() {
    const closed = new Promise<void>((resolve) => { this.server!.close(() => resolve()); });
    for (const socket of this.sockets) socket.destroy();
    await closed;
  }
}

const CODE = 'terrain-fictif-2026';

async function login(page: Page, email: string, home: RegExp) {
  await page.goto('/connexion');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mot de passe').fill('FodipDemo2026!');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(home);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

async function unlock(page: Page, code: string) {
  await page.getByLabel('Code de protection').fill(code);
  await page.getByRole('button', { name: 'Déverrouiller' }).click();
}

/** Everything the device holds for this site, as text. */
async function deviceContent(page: Page) {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('fodip-terrain');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = database.transaction('brouillons').objectStore('brouillons').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    const text = (value: unknown) => value instanceof ArrayBuffer || value instanceof Uint8Array ? new TextDecoder().decode(value) : String(value);
    const pages = await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname)));
    return { drafts: rows.filter((row) => row.id !== 'salt').length, text: rows.flatMap((row) => Object.values(row).map(text)).join('\n'), cached: pages.flat() };
  });
}

test('an agent reports a visit through a real outage and a conflict, then the Direction validates it', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const purpose = `Visite synthétique ${Date.now()}`;
  // A different period each time: one impact record per financing and period.
  const period = new Date(Date.now() - (30 + Math.floor(Math.random() * 3000)) * 86_400_000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);

  await login(page, 'qualification-direction@fodip.local', /\/direction\/tableau-de-bord$/);
  await page.goto('/direction/visites');
  await page.getByLabel('Financement', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Agent', { exact: true }).selectOption({ label: 'Agent QUALIFICATION' });
  await page.getByLabel('Date prévue').fill(today);
  await page.getByLabel('Objet').fill(purpose);
  await page.getByRole('button', { name: 'Planifier' }).click();
  await expect(page.getByText('Visite planifiée.')).toBeVisible();

  // Same sessions: a training belongs to a support plan with a measurable goal.
  const training = `Gestion de trésorerie ${Date.now()}`;
  await page.goto('/direction/accompagnement');
  await page.getByLabel('Titre').fill(training);
  await page.getByLabel('Ce qu’elle apporte').fill('Tenir un plan de trésorerie');
  await page.getByLabel('Durée (heures)').fill('12');
  await page.getByRole('button', { name: 'Ajouter au catalogue' }).click();
  await expect(page.getByText('Formation ajoutée.')).toBeVisible();
  await page.getByLabel('Financement', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Agent', { exact: true }).selectOption({ label: 'Agent QUALIFICATION' });
  await page.getByLabel('Objectif du plan').fill('Suivi synthétique');
  await page.getByRole('button', { name: 'Ouvrir le plan' }).click();
  // On a retry the plan is already open: what matters is that exactly one is.
  const openPlan = page.getByTestId('support-plan').filter({ hasText: 'Plan ouvert' });
  await expect(openPlan).toHaveCount(1);

  const relay = new Relay(new URL(baseURL!));
  await relay.start();
  const field = await browser.newContext({ baseURL: `http://127.0.0.1:${relay.port}` });
  try {
    const agent = await field.newPage();
    await login(agent, 'qualification-agent@fodip.local', /\/agent\/tableau-de-bord$/);
    await agent.goto('/agent/accompagnement');
    const plan = agent.getByTestId('support-plan').filter({ hasText: 'Plan ouvert' });
    await plan.getByLabel('Formation', { exact: true }).selectOption({ label: `${training} (12 h)` });
    await plan.getByLabel('Date prévue').fill(today);
    await plan.getByLabel('Ce qui sera mesuré').fill('Mois de trésorerie suivis');
    await plan.getByLabel('Valeur de départ').fill('0');
    await plan.getByLabel('Valeur visée').fill('6');
    await plan.getByRole('button', { name: 'Ajouter au plan' }).click();
    const step = agent.getByTestId('support-step').filter({ hasText: training });
    await step.getByLabel('Date de la séance').fill(today);
    await step.getByLabel('Heures suivies').fill('12');
    await step.getByRole('button', { name: 'Enregistrer la participation' }).click();
    await step.getByLabel('Valeur mesurée').fill('3');
    await step.getByLabel('Date de la mesure').fill(today);
    await step.getByRole('button', { name: 'Enregistrer le résultat' }).click();
    await expect(step).toContainText('soit 50 % du chemin prévu');
    await expect(step).toContainText('à confirmer par l’entreprise');

    await agent.goto('/saisie-terrain');
    await expect(agent.getByTestId('field-state')).toHaveText('Page disponible hors ligne sur cet appareil.', { timeout: 30_000 });
    await unlock(agent, CODE);
    const visit = agent.getByTestId('field-visit').filter({ hasText: purpose });
    await visit.getByRole('button', { name: 'Saisir le rapport' }).click();
    await agent.getByLabel('Date de la visite').fill(today);
    await agent.getByLabel('Période mesurée, arrêtée au').fill(period);
    await agent.getByLabel('Nombre d’employés').fill('12');
    await agent.getByLabel('Preuve pour les emplois').selectOption('CONSTAT');
    await agent.getByLabel('Observations, sans nom de personne').fill('OBSERVATION-SECRETE');
    // A synthetic phone photo, stored lying down and carrying phone metadata.
    await agent.getByLabel('Ajouter une photo').setInputFiles(path.resolve(__dirname, '../../api/test/fixtures/photo-telephone.jpg'));
    await expect(agent.getByAltText('Photo 1 du brouillon')).toBeVisible();
    await agent.getByLabel(/a accepté ces photos/).check();
    await agent.getByLabel(/a accepté la collecte/).check();
    await agent.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
    await expect(agent.getByText(/Brouillon chiffré et enregistré/)).toBeVisible();

    // What a lost device would reveal: no content, no code, no API response.
    const device = await deviceContent(agent);
    expect(device.drafts).toBe(1);
    expect(device.text).not.toContain('OBSERVATION-SECRETE');
    expect(device.text).not.toContain('data:image');
    expect(device.text).not.toContain(CODE);
    expect(device.cached.filter((path) => path.startsWith('/api/'))).toEqual([]);

    await relay.cut();
    await agent.reload();
    await expect(agent.getByTestId('field-state')).toContainText('Hors ligne');
    await unlock(agent, 'mauvais-code');
    await expect(agent.getByText(/Code incorrect/)).toBeVisible();
    await unlock(agent, CODE);
    await agent.getByRole('button', { name: 'Modifier le brouillon' }).click();
    await agent.getByLabel('Nombre d’employés').fill('15');
    await agent.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
    await agent.getByRole('button', { name: 'Transmettre' }).click();
    await expect(agent.getByText(/Pas de connexion\. Le brouillon est conservé/)).toBeVisible();

    await relay.start();
    await agent.getByRole('button', { name: 'Réessayer la connexion' }).click();
    await expect(visit).toBeVisible();
    // Another device of the same agent sends first.
    const visits = await (await agent.request.get('/api/agent/visites')).json() as { id: string; objet: string }[];
    const { id } = visits.find((item) => item.objet === purpose)!;
    const other = await agent.request.post(`/api/agent/visites/${id}/report`, {
      headers: { origin: `http://127.0.0.1:${relay.port}` },
      data: { cle: crypto.randomUUID(), revision: 0, dateVisite: today, periode: period, consentement: true, nombreEmployes: 9, preuveEmploi: 'DECLARATION' },
    });
    expect(other.status()).toBe(200);
    await visit.getByRole('button', { name: 'Transmettre' }).click();
    const conflict = agent.getByRole('region', { name: 'Conflit' });
    await expect(conflict).toContainText('9 employés');
    await expect(conflict).toContainText('15 employés');
    await conflict.getByRole('button', { name: 'Garder ma version' }).click();
    await visit.getByRole('button', { name: 'Transmettre' }).click();
    await expect(agent.getByText(/Rapport transmis/)).toBeVisible();
    expect((await deviceContent(agent)).drafts).toBe(0);

    // Leaving the account erases what was not sent, after a warning.
    await visit.getByRole('button', { name: 'Saisir le rapport' }).click();
    await agent.getByLabel(/a accepté la collecte/).check();
    await agent.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
    await expect(visit.getByRole('button', { name: 'Modifier le brouillon' })).toBeVisible();
    await agent.goto('/agent/tableau-de-bord');
    agent.once('dialog', (dialog) => { expect(dialog.message()).toContain('brouillons de visite non envoyés'); void dialog.accept(); });
    await agent.getByRole('button', { name: 'Déconnexion' }).first().click();
    await expect(agent).toHaveURL(/\/connexion/);
    expect((await deviceContent(agent)).drafts).toBe(0);
  } finally {
    await field.close();
    await relay.cut().catch(() => undefined);
  }

  await page.goto('/direction/visites');
  const received = page.getByTestId('visit').filter({ hasText: purpose });
  await expect(received).toContainText('15 employés');
  await expect(received).toContainText('version 2');
  // Shown upright, and stored without what the phone had written in it.
  const served = page.waitForResponse((response) => /\/visites\/photos\//.test(response.url()));
  await received.getByRole('button', { name: 'Voir la photo 1' }).click();
  expect((await (await served).body()).includes('Exif')).toBe(false);
  const shown = received.getByAltText(/Photo 1 de la visite/);
  await expect.poll(() => shown.evaluate((image: HTMLImageElement) => image.naturalWidth > image.naturalHeight)).toBe(true);
  await received.getByRole('button', { name: 'Valider' }).click();
  await expect(page.getByText('Rapport validé et ajouté au suivi d’impact.')).toBeVisible();
  await expect(received).toContainText('Validée');

  await page.goto('/direction/accompagnement');
  await expect(page.getByRole('row').filter({ hasText: training })).toContainText('0 sur 1');
  await openPlan.getByLabel('Bilan').fill('Objectif à moitié atteint (synthétique)');
  await openPlan.getByRole('button', { name: 'Clore le plan' }).click();
  await expect(page.getByText('Plan clos.')).toBeVisible();
  await expect(openPlan).toHaveCount(0);
});

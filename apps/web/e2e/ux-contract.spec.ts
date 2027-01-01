import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { useNeutralBrand } from './neutral-brand';

const sessions = new Map<string, Awaited<ReturnType<BrowserContext['cookies']>>>();

/** One real login per account for the whole file: each account is allowed five a minute, for every spec together. */
async function login(page: Page, account: string) {
  const known = sessions.get(account);
  if (known) return page.context().addCookies(known);
  const response = await page.request.post('/api/session/login', {
    headers: { origin: new URL(test.info().project.use.baseURL!).origin },
    data: { email: `qualification-${account}@fodip.local`, password: 'FodipDemo2026!' },
  });
  expect(response.ok()).toBeTruthy();
  sessions.set(account, await page.context().cookies());
}

for (const [account, home, cards] of [
  ['agent', '/agent/tableau-de-bord', 4], ['comite', '/comite/tableau-de-bord', 4], ['auditeur', '/auditeur/tableau-de-bord', 4],
  ['admin', '/administration/tableau-de-bord', 4], ['partenaire', '/partenaire/financements', 4],
] as const) {
  test(`a figure that cannot be read is never shown as zero (${account})`, async ({ page }) => {
    await login(page, account);
    await page.route(/\/api\/(?!session\/)/, (route) => route.fulfill({ status: 503, json: { message: 'Panne simulée' } }));
    await page.goto(home);
    await expect(page.getByText('Panne simulée').first()).toBeVisible();
    await expect(page.locator('[data-kpi-card]').getByText('Donnée indisponible')).toHaveCount(cards);
    await expect(page.locator('[data-kpi-value]')).toHaveCount(0);
  });
}

test('the cockpit says what its period applies to and where it differs from the indicators', async ({ page }) => {
  await useNeutralBrand(page);
  await login(page, 'direction');
  await page.goto('/direction/tableau-de-bord');
  const card = (label: string) => page.locator('[data-kpi-card]').filter({ has: page.getByText(label, { exact: true }) });
  await expect(card('Montant décaissé')).toContainText('Toute la période');
  await page.getByLabel('Période — du').fill('2026-01-01');
  await expect(card('Montant accordé')).toContainText('Depuis le 01/01/2026, selon la date de dépôt du dossier');
  await page.getByLabel('au', { exact: true }).fill('2026-12-31');
  await expect(card('Montant accordé')).toContainText('Du 01/01/2026 au 31/12/2026, selon la date de dépôt du dossier');
  await expect(card('Montant décaissé')).toContainText('selon la date de création du financement');

  const differences = page.getByTestId('kpi-differences');
  await differences.locator('summary').click();
  await expect(differences.getByRole('listitem')).toHaveCount(4);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').map(({ id, nodes }) => `${id}: ${nodes.map(({ target, any }) => `${target} ${any[0]?.message}`).join(' | ')}`)).toEqual([]);

  await differences.getByRole('link', { name: /Ouvrir les indicateurs/ }).click();
  await expect(page).toHaveURL(/\/direction\/indicateurs$/);
});

test('the demonstration banner never covers the top bar, and amounts keep their unit visible', async ({ page }) => {
  await page.route('**/api/config', (route) => route.fulfill({ json: { demoMode: true } }));
  await login(page, 'auditeur');
  for (const width of [1366, 1100, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/auditeur/tableau-de-bord');
    await expect(page.locator('[data-kpi-value]').first()).toBeVisible();
    const banner = (await page.getByText('Données de démonstration — aucune donnée réelle').boundingBox())!;
    const topbar = (await page.locator('header').first().boundingBox())!;
    expect(topbar.y).toBeGreaterThanOrEqual(banner.y + banner.height - 1);
    const cut = await page.locator('[data-kpi-card]').evaluateAll((cards) => cards.filter((card) => card.scrollWidth > card.clientWidth).length);
    expect(cut).toBe(0);
    // The definition is fully readable, not clipped by its card.
    const definition = page.locator('[data-kpi-card]').first().getByRole('tooltip');
    await definition.locator('..').hover();
    await expect(definition).toHaveCSS('opacity', '1');
    expect(await definition.evaluate((element) => getComputedStyle(element.closest('[data-kpi-card]')!).overflow)).toBe('visible');
  }
});

test('opening a file does not download its documents: each download is recorded in the audit trail', async ({ page }) => {
  await login(page, 'agent');
  const downloads: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/download')) downloads.push(request.url()); });
  await page.route('**/download', (route) => route.fulfill({ contentType: 'text/plain', body: 'synthetic' }));
  await page.route('**/api/agent/dossiers/60000000-0000-4000-8000-000000000009', async (route) => {
    const body = await (await route.fetch()).json();
    const document = { id: '00000000-0000-4000-8000-000000000001', typeDocument: 'NIF', nomFichier: 'fictif.png', statut: 'A_VERIFIER', createdAt: new Date().toISOString() };
    await route.fulfill({ json: { ...body, documents: [{ ...body.documents?.[0], ...document }] } });
  });
  await page.goto('/agent/dossiers/60000000-0000-4000-8000-000000000009');
  const open = page.getByRole('link', { name: 'Ouvrir', exact: true });
  await open.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  expect(downloads).toEqual([]);
  await expect(open).toHaveAttribute('href', /\/api\/agent\/documents\/.*\/download$/);
});

test('changing a filter while the previous answer is still arriving does not break the cockpit', async ({ page }) => {
  // The first filtered answer is dropped while its body is being read: the browser reports it at that moment.
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (!String(input).includes('/api/direction/dashboard?from=') || String(input).includes('to=')) return response;
      const dropped = new Promise((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new DOMException('dropped', 'AbortError'))); });
      Object.defineProperty(response, 'json', { value: () => dropped });
      return response;
    };
  });
  await login(page, 'direction');
  await page.goto('/direction/tableau-de-bord');
  await expect(page.locator('[data-kpi-card]').first()).toContainText('Toute la période');
  const firstAnswer = page.waitForResponse((response) => /dashboard\?from=2026-01-01$/.test(response.url()));
  await page.getByLabel('Période — du').fill('2026-01-01');
  await firstAnswer;
  await page.getByLabel('au', { exact: true }).fill('2026-12-31');
  await expect(page.locator('[data-kpi-card]').first()).toContainText('Du 01/01/2026 au 31/12/2026');
});

test('changing page while the session check is still arriving keeps the person in their workspace', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch;
    let first = true;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (!first || !init?.signal || !String(input).endsWith('/api/session/me')) return response;
      first = false;
      const dropped = new Promise((_, reject) => { init.signal!.addEventListener('abort', () => reject(new DOMException('dropped', 'AbortError'))); });
      Object.defineProperty(response, 'json', { value: () => dropped });
      document.documentElement.dataset.sessionAnswer = 'arriving';
      return response;
    };
  });
  await login(page, 'agent');
  await page.goto('/agent/tableau-de-bord');
  await expect(page.locator('html[data-session-answer="arriving"]')).toBeAttached();
  await page.getByRole('complementary').getByRole('link', { name: 'Dossiers', exact: true }).click();
  await expect(page).toHaveURL(/\/agent\/dossiers$/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/agent\/dossiers$/);
});

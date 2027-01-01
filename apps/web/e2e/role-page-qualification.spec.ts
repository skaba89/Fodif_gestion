import { readdirSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';

type PortalId = 'entrepreneur' | 'agent' | 'comite' | 'direction' | 'administration' | 'auditeur' | 'partenaire';
type RouteCase = { source: string; sample: string; expected?: string };
type RoleCase = {
  role: string;
  roleLabel: string;
  email: string;
  portal: PortalId;
  home: string;
  forbidden: string;
  mobileRoute?: string;
  canReadNotifications?: boolean;
};

const DEMO_PASSWORD = 'FodipDemo2026!';
const APP_DIR = path.resolve(process.cwd(), 'app');
const CLIENT_REDIRECT_TIMEOUT_MS = 15_000;

const PUBLIC_ROUTES = [
  '/', '/accessibilite', '/assistance', '/confidentialite', '/connexion', '/design-system', '/hors-ligne', '/mentions-legales',
] as const;
const SHARED_AUTH_ROUTES = ['/mes-donnees', '/notifications', '/profil', '/saisie-terrain'] as const;
const LEGACY_LOGIN_ROUTES = [
  '/administration/connexion',
  '/agent/connexion',
  '/auditeur/connexion',
  '/comite/connexion',
  '/direction/connexion',
  '/entrepreneur/connexion',
  '/partenaire/connexion',
] as const;

const PORTAL_ROUTES: Record<PortalId, RouteCase[]> = {
  administration: [
    { source: '/administration/tableau-de-bord', sample: '/administration/tableau-de-bord' },
    { source: '/administration/journal', sample: '/administration/journal' },
    { source: '/administration/recuperation', sample: '/administration/recuperation' },
    { source: '/administration/utilisateurs', sample: '/administration/utilisateurs' },
  ],
  agent: [
    { source: '/agent', sample: '/agent', expected: '/agent/tableau-de-bord' },
    { source: '/agent/tableau-de-bord', sample: '/agent/tableau-de-bord' },
    { source: '/agent/accompagnement', sample: '/agent/accompagnement' },
    { source: '/agent/annuaire', sample: '/agent/annuaire' },
    { source: '/agent/dossiers', sample: '/agent/dossiers' },
    {
      source: '/agent/dossiers/[id]',
      sample: '/agent/dossiers/60000000-0000-4000-8000-000000000008',
    },
    { source: '/agent/programmes', sample: '/agent/programmes' },
  ],
  auditeur: [
    { source: '/auditeur', sample: '/auditeur', expected: '/auditeur/tableau-de-bord' },
    { source: '/auditeur/programmes', sample: '/auditeur/programmes' },
    { source: '/auditeur/tableau-de-bord', sample: '/auditeur/tableau-de-bord' },
    {
      source: '/auditeur/dossiers/[id]',
      sample: '/auditeur/dossiers/60000000-0000-4000-8000-000000000002',
    },
    { source: '/auditeur/garanties', sample: '/auditeur/garanties' },
    {
      source: '/auditeur/financements/[id]',
      sample: '/auditeur/financements/80000000-0000-4000-8000-000000000001',
    },
  ],
  comite: [
    { source: '/comite', sample: '/comite', expected: '/comite/tableau-de-bord' },
    { source: '/comite/tableau-de-bord', sample: '/comite/tableau-de-bord' },
    { source: '/comite/dossiers', sample: '/comite/dossiers', expected: '/comite/dossiers?vue=ORDRE_DU_JOUR' },
    {
      source: '/comite/dossiers/[id]',
      sample: '/comite/dossiers/60000000-0000-4000-8000-000000000005',
    },
    { source: '/comite/garanties', sample: '/comite/garanties' },
    { source: '/comite/programmes', sample: '/comite/programmes' },
  ],
  direction: [
    { source: '/direction/financements', sample: '/direction/financements' },
    {
      source: '/direction/financements/[id]',
      sample: '/direction/financements/80000000-0000-4000-8000-000000000001',
    },
    { source: '/direction/garanties', sample: '/direction/garanties' },
    { source: '/direction/accompagnement', sample: '/direction/accompagnement' },
    { source: '/direction/annuaire', sample: '/direction/annuaire' },
    { source: '/direction/visites', sample: '/direction/visites' },
    { source: '/direction/indicateurs', sample: '/direction/indicateurs' },
    { source: '/direction/programmes', sample: '/direction/programmes' },
    { source: '/direction/rapprochements', sample: '/direction/rapprochements' },
    { source: '/direction/scoring', sample: '/direction/scoring' },
    { source: '/direction/risques', sample: '/direction/risques' },
    { source: '/direction/tableau-de-bord', sample: '/direction/tableau-de-bord' },
  ],
  entrepreneur: [
    { source: '/entrepreneur', sample: '/entrepreneur' },
    { source: '/entrepreneur/demande', sample: '/entrepreneur/demande' },
    { source: '/entrepreneur/entreprise', sample: '/entrepreneur/entreprise' },
    { source: '/entrepreneur/programmes', sample: '/entrepreneur/programmes' },
    { source: '/entrepreneur/suivi', sample: '/entrepreneur/suivi' },
    { source: '/entrepreneur/accompagnement', sample: '/entrepreneur/accompagnement' },
    { source: '/entrepreneur/annuaire', sample: '/entrepreneur/annuaire' },
    { source: '/entrepreneur/tresorerie', sample: '/entrepreneur/tresorerie' },
    {
      source: '/entrepreneur/suivi/[id]/documents',
      sample: '/entrepreneur/suivi/60000000-0000-4000-8000-000000000003/documents',
    },
  ],
  partenaire: [
    { source: '/partenaire', sample: '/partenaire', expected: '/partenaire/tableau-de-bord' },
    { source: '/partenaire/tableau-de-bord', sample: '/partenaire/tableau-de-bord' },
    { source: '/partenaire/garanties', sample: '/partenaire/garanties' },
    { source: '/partenaire/operations', sample: '/partenaire/operations' },
    { source: '/partenaire/financements', sample: '/partenaire/financements' },
    {
      source: '/partenaire/financements/[id]',
      sample: '/partenaire/financements/80000000-0000-4000-8000-000000000001',
    },
  ],
};

const ROLE_CASES: RoleCase[] = [
  {
    role: 'PME', roleLabel: 'PME', email: 'qualification-pme@fodip.local', portal: 'entrepreneur',
    home: '/entrepreneur', forbidden: '/direction/tableau-de-bord', mobileRoute: '/entrepreneur/suivi',
  },
  {
    role: 'AGENT_FODIP', roleLabel: 'Agent FODIP', email: 'qualification-agent@fodip.local', portal: 'agent',
    home: '/agent/tableau-de-bord', forbidden: '/partenaire/financements', mobileRoute: '/agent/dossiers',
  },
  {
    role: 'COMITE_FINANCEMENT', roleLabel: 'Comité de financement', email: 'qualification-comite@fodip.local', portal: 'comite',
    home: '/comite/tableau-de-bord', forbidden: '/administration/utilisateurs', mobileRoute: '/comite/dossiers',
  },
  {
    role: 'DIRECTION_FODIP', roleLabel: 'Direction FODIP', email: 'qualification-direction@fodip.local', portal: 'direction',
    home: '/direction/tableau-de-bord', forbidden: '/entrepreneur', mobileRoute: '/direction/financements',
  },
  {
    role: 'ANALYSTE', roleLabel: 'Analyste', email: 'qualification-analyste@fodip.local', portal: 'direction',
    home: '/direction/tableau-de-bord', forbidden: '/administration/utilisateurs', mobileRoute: '/direction/programmes',
  },
  {
    role: 'AUDITEUR', roleLabel: 'Auditeur', email: 'qualification-auditeur@fodip.local', portal: 'auditeur',
    home: '/auditeur/tableau-de-bord', forbidden: '/partenaire/financements', mobileRoute: '/auditeur/programmes',
  },
  {
    role: 'PARTENAIRE_BANCAIRE', roleLabel: 'Partenaire bancaire', email: 'qualification-partenaire@fodip.local', portal: 'partenaire',
    home: '/partenaire/tableau-de-bord', forbidden: '/direction/tableau-de-bord',
    mobileRoute: '/partenaire/financements/[id]', canReadNotifications: false,
  },
  {
    role: 'SUPER_ADMIN', roleLabel: 'Super administrateur', email: 'qualification-admin@fodip.local', portal: 'administration',
    home: '/administration/tableau-de-bord', forbidden: '/entrepreneur', mobileRoute: '/administration/utilisateurs',
  },
];

// Lecture API par rôle, d'après les permissions des migrations SQL et les rôles exigés par chaque
// contrôleur. SUPER_ADMIN reçoit toutes les permissions et n'est donc pas un témoin de refus.
const ANY_ID = '00000000-0000-4000-8000-000000000000';
const API_READS: Record<string, string[]> = {
  '/api/administration/users': [],
  '/api/administration/summary': [],
  '/api/administration/roles': [],
  '/api/agent/dossiers': ['AGENT_FODIP'],
  '/api/comite/dossiers': ['COMITE_FINANCEMENT'],
  '/api/auditeur/journal': ['AUDITEUR'],
  '/api/direction/dashboard': ['ANALYSTE', 'DIRECTION_FODIP'],
  '/api/direction/financements': ['ANALYSTE', 'AUDITEUR', 'DIRECTION_FODIP'],
  '/api/direction/financements/eligibles': ['DIRECTION_FODIP'],
  '/api/direction/garanties': ['ANALYSTE', 'AUDITEUR', 'COMITE_FINANCEMENT', 'DIRECTION_FODIP'],
  '/api/partenaire/garanties': ['PARTENAIRE_BANCAIRE'],
  '/api/direction/programmes': ['DIRECTION_FODIP'],
  '/api/direction/rapprochements': ['ANALYSTE', 'AUDITEUR', 'DIRECTION_FODIP'],
  '/api/direction/rapprochements/imports': ['ANALYSTE', 'AUDITEUR', 'DIRECTION_FODIP'],
  '/api/direction/risques': ['ANALYSTE', 'AUDITEUR', 'DIRECTION_FODIP'],
  '/api/direction/visites': ['ANALYSTE', 'AUDITEUR', 'DIRECTION_FODIP'],
  '/api/direction/visites/choices': ['DIRECTION_FODIP'],
  '/api/agent/visites': ['AGENT_FODIP'],
  '/api/direction/indicateurs': ['ANALYSTE', 'DIRECTION_FODIP'],
  '/api/direction/indicateurs/export?indicateur=DECAISSE': ['ANALYSTE', 'DIRECTION_FODIP'],
  '/api/direction/scoring': ['ANALYSTE', 'DIRECTION_FODIP'],
  '/api/partenaire/financements': ['PARTENAIRE_BANCAIRE'],
  '/api/partenaire/operations': ['PARTENAIRE_BANCAIRE'],
  '/api/pme/dossiers': ['PME'],
  '/api/pme/entreprise': ['PME'],
  '/api/pme/tresorerie': ['PME'],
  '/api/pme/annuaire': ['PME'],
  '/api/pme/accompagnement/me': ['PME'],
  '/api/agent/accompagnement/assigned': ['AGENT_FODIP'],
  '/api/direction/accompagnement': ['ANALYSTE', 'DIRECTION_FODIP'],
  '/api/direction/accompagnement/export': ['DIRECTION_FODIP'],
  '/api/agent/annuaire': ['AGENT_FODIP'],
  '/api/direction/annuaire': ['ANALYSTE', 'DIRECTION_FODIP'],
  '/api/agent/dossiers/60000000-0000-4000-8000-000000000008/tresorerie': ['AGENT_FODIP'],
  '/api/programme-proposals': ['AGENT_FODIP', 'ANALYSTE', 'DIRECTION_FODIP'],
};
// Actions sensibles : seuls les refus sont exécutés, avec un identifiant inexistant.
const API_WRITES: Record<string, string[]> = {
  '/api/administration/users': [],
  [`/api/agent/dossiers/${ANY_ID}/review`]: ['AGENT_FODIP'],
  [`/api/agent/documents/${ANY_ID}/analysis`]: ['AGENT_FODIP'],
  [`/api/agent/documents/${ANY_ID}/analysis/fields/${ANY_ID}`]: ['AGENT_FODIP'],
  [`/api/comite/dossiers/${ANY_ID}/decision`]: ['COMITE_FINANCEMENT'],
  [`/api/direction/financements/applications/${ANY_ID}`]: ['DIRECTION_FODIP'],
  [`/api/direction/financements/${ANY_ID}/decaissements`]: ['DIRECTION_FODIP'],
  [`/api/direction/financements/${ANY_ID}/remboursements`]: ['DIRECTION_FODIP'],
  '/api/direction/garanties': ['DIRECTION_FODIP'],
  [`/api/direction/garanties/${ANY_ID}/engage`]: ['DIRECTION_FODIP'],
  [`/api/direction/garanties/claims/${ANY_ID}/reject`]: ['DIRECTION_FODIP'],
  [`/api/partenaire/garanties/${ANY_ID}/claims`]: ['PARTENAIRE_BANCAIRE'],
  '/api/direction/rapprochements': ['DIRECTION_FODIP'],
  '/api/direction/rapprochements/imports': ['DIRECTION_FODIP'],
  [`/api/direction/rapprochements/imports/${ANY_ID}/integrate`]: ['DIRECTION_FODIP'],
  '/api/direction/visites': ['DIRECTION_FODIP'],
  [`/api/direction/visites/${ANY_ID}/validate`]: ['DIRECTION_FODIP'],
  [`/api/agent/visites/${ANY_ID}/report`]: ['AGENT_FODIP'],
  [`/api/agent/visites/${ANY_ID}/photos`]: ['AGENT_FODIP'],
  '/api/direction/risques/thresholds': ['DIRECTION_FODIP'],
  '/api/direction/risques/snapshots': ['DIRECTION_FODIP'],
  '/api/pme/tresorerie/consent': ['PME'],
  '/api/pme/annuaire/me/profile': ['PME'],
  '/api/direction/accompagnement/trainings': ['DIRECTION_FODIP'],
  [`/api/agent/accompagnement/steps/${ANY_ID}/attendance`]: ['AGENT_FODIP'],
  [`/api/pme/accompagnement/steps/${ANY_ID}/confirm`]: ['PME'],
  [`/api/pme/annuaire/needs/${ANY_ID}/interest`]: ['PME'],
  [`/api/agent/annuaire/${ANY_ID}`]: ['AGENT_FODIP'],
  '/api/pme/tresorerie/months': ['PME'],
  [`/api/partenaire/financements/${ANY_ID}/decaissements`]: ['PARTENAIRE_BANCAIRE'],
};

const HOME_API: Record<PortalId, string> = {
  administration: '**/api/administration/summary*',
  agent: '**/api/agent/dossiers/summary*',
  auditeur: '**/api/auditeur/**',
  comite: '**/api/comite/dossiers/summary*',
  direction: '**/api/direction/dashboard*',
  entrepreneur: '**/api/pme/**',
  partenaire: '**/api/partenaire/dashboard*',
};

function discoverPageRoutes(directory: string, relative = ''): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!relative && entry.name === 'api') continue;
      routes.push(...discoverPageRoutes(path.join(directory, entry.name), path.join(relative, entry.name)));
      continue;
    }
    if (entry.name !== 'page.tsx') continue;
    const normalized = relative.split(path.sep).filter(Boolean).join('/');
    routes.push(normalized ? `/${normalized}` : '/');
  }
  return routes.sort();
}

function allDeclaredRoutes() {
  return [
    ...PUBLIC_ROUTES,
    ...SHARED_AUTH_ROUTES,
    ...LEGACY_LOGIN_ROUTES,
    ...Object.values(PORTAL_ROUTES).flat().map((route) => route.source),
  ].sort();
}

function pathPattern(value: string) {
  return new RegExp(`${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
}

async function login(page: Page, roleCase: RoleCase) {
  await page.goto('/connexion');
  await page.getByLabel('Email').fill(roleCase.email);
  await page.getByLabel('Mot de passe').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(pathPattern(roleCase.home));
}

async function expectAccountPageVisuals(page: Page, routeLabel: string) {
  // Certaines pages affichent un titre provisoire pendant le chargement, puis le remplacent : mesurer
  // la page définitive, jamais l'état de chargement ni un titre déjà retiré du document.
  const loading = page.locator('[role="status"][aria-label^="Chargement"]')
    .or(page.getByText(/^Chargement.*…$/))
    .filter({ visible: true });
  await expect(loading, `${routeLabel} must finish loading`).toHaveCount(0, { timeout: 15_000 });

  const headings = page.getByRole('heading', { level: 1 });
  await expect(headings.first()).toBeVisible();
  await expect(headings, `${routeLabel} must expose one clear page title`).toHaveCount(1);

  const measure = () => headings.first().evaluate((heading) => {
    const style = window.getComputedStyle(heading);
    const main = heading.closest('main');
    return {
      fontSize: Number.parseFloat(style.fontSize),
      mainWidth: main?.getBoundingClientRect().width ?? 0,
      viewportWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      // Named in the failure message: a bare width says nothing about which element to fix.
      overflowing: [...document.querySelectorAll('body *')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          const viewport = document.documentElement.clientWidth;
          // scrollWidth also catches text spilling out of a box that itself fits the viewport.
          const spills = element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1
            && getComputedStyle(element).overflowX === 'visible' && box.left + element.scrollWidth > viewport + 1;
          return box.width > 0 && (box.right > viewport + 1 || spills);
        })
        .slice(-8)
        .map((element) => `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''} → ${Math.round(element.getBoundingClientRect().left + element.scrollWidth)}px`),
    };
  });

  // A title replaced during the measurement is detached and has no size: measure its replacement.
  let visual = await measure();
  await expect(async () => {
    if (!(visual.fontSize > 0)) visual = await measure();
    expect(visual.fontSize, `${routeLabel} H1 was replaced while being measured`).toBeGreaterThan(0);
  }).toPass({ timeout: 10_000 });
  const maxTitleSize = visual.viewportWidth <= 620 ? 34 : 42;
  expect(
    visual.fontSize,
    `${routeLabel} H1 is too large for the institutional hierarchy (${visual.fontSize}px > ${maxTitleSize}px)`,
  ).toBeLessThanOrEqual(maxTitleSize);
  expect(visual.mainWidth, `${routeLabel} main content must stay inside the viewport`).toBeLessThanOrEqual(visual.viewportWidth + 1);
  expect(
    visual.scrollWidth,
    `${routeLabel} must not create page-level horizontal overflow (${visual.scrollWidth}px > ${visual.viewportWidth}px): ${visual.overflowing.join(' | ')}`,
  ).toBeLessThanOrEqual(visual.viewportWidth + 1);
}

async function expectAccessible(page: Page, routeLabel: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.nodes.slice(0, 4).map((node) => `${node.target.join(' ')} (${node.any[0]?.message ?? node.failureSummary ?? ''})`).join(' | ')}`);
  expect.soft(serious, `${routeLabel} must not expose serious WCAG violations`).toEqual([]);
}

async function expectApiBoundaries(page: Page, role: string) {
  for (const [endpoint, allowed] of Object.entries(API_READS)) {
    const status = (await page.request.get(endpoint)).status();
    expect.soft(status, `GET ${endpoint} as ${role}`).toBe(allowed.includes(role) ? 200 : 403);
  }
  for (const [endpoint, allowed] of Object.entries(API_WRITES)) {
    if (allowed.includes(role)) continue;
    const status = (await page.request.post(endpoint, { data: {} })).status();
    expect.soft(status, `POST ${endpoint} as ${role}`).toBe(403);
  }
}

async function expectAuditJourney(page: Page) {
  await page.goto('/auditeur/tableau-de-bord');
  const portfolio = page.getByRole('table', { name: 'Portefeuille de financements audité' });
  const journal = page.getByRole('table', { name: 'Journal d’audit de la plateforme' });
  await expect(portfolio.getByRole('link', { name: 'Voir le dossier' }).first()).toBeVisible();

  // Saisir un filtre ne lance aucune requête avant « Appliquer le filtre ».
  const requests: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/api/auditeur/')) requests.push(request.url()); });
  await page.getByLabel('Action', { exact: true }).fill('ACTION_INEXISTANTE');
  await page.waitForTimeout(500);
  expect(requests, 'Typing must not query the journal').toEqual([]);
  await page.getByRole('button', { name: 'Appliquer le filtre' }).click();
  await expect(page.getByText('Aucune trace d’audit ne correspond aux critères.').first()).toBeVisible();

  // « Jusqu'au » inclut toute la journée choisie : les connexions du jour restent visibles.
  await page.getByLabel('Action', { exact: true }).fill('');
  await page.getByLabel('Jusqu’au').fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel('Depuis le').fill(new Date().toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Appliquer le filtre' }).click();
  await expect(journal.getByRole('row').nth(1)).toBeVisible();

  await portfolio.getByRole('link', { name: 'Voir le dossier' }).first().click();
  await expect(page).toHaveURL(/\/auditeur\/dossiers\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Preuve chronologique' })).toBeVisible();
  await expect(page.locator('main form'), 'The auditor must stay read-only').toHaveCount(0);
  await page.goto('/auditeur/tableau-de-bord');
  await portfolio.getByRole('link', { name: 'Voir le détail' }).first().click();
  await expect(page).toHaveURL(/\/auditeur\/financements\/[0-9a-f-]{36}$/);
  await expectAccountPageVisuals(page, '/auditeur/financements/[id]');
  await expect(page.locator('main form'), 'The auditor must stay read-only').toHaveCount(0);
}

// Panne simulée de l'API d'accueil : seul l'affichage de l'erreur est vérifié ici.
async function expectVisibleFailure(signedIn: Page, roleCase: RoleCase, browser: Browser) {
  // Sous WebKit, les requêtes d'une page contrôlée par le service worker échappent à page.route.
  // Le service worker ne traite aucune route /api/ : le bloquer ici ne change pas l'écran testé.
  const context = await browser.newContext({
    storageState: await signedIn.context().storageState(), serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const pattern = HOME_API[roleCase.portal];
  const message = 'Service momentanément indisponible (panne simulée)';
  await page.route(pattern, (route) => route.fulfill({ status: 503, json: { message } }));
  await page.goto(roleCase.home);
  await expect(page.getByText(message).first(), `${roleCase.home} must explain the failure`).toBeVisible();
  await context.close();
}

async function expectHealthyPage(page: Page, route: RouteCase, apiErrors: string[]) {
  const before = apiErrors.length;
  await page.goto(route.sample);
  await expect(page).toHaveURL(pathPattern(route.expected ?? route.sample));

  await expectAccountPageVisuals(page, route.sample);
  await expectAccessible(page, route.sample);

  expect(apiErrors.slice(before), `${route.sample} returned failing API responses`).toEqual([]);
}

async function expectShellPrivacy(page: Page, roleCase: RoleCase) {
  const shell = page.locator('[data-portal-context]').first();
  await expect(shell).toHaveCount(1);

  const sidebar = shell.locator('aside').first();
  const topbar = shell.locator('header').first();
  await expect(sidebar).toHaveCount(1);
  await expect(topbar).toHaveCount(1);

  const sidebarText = (await sidebar.textContent()) ?? '';
  const topbarText = (await topbar.textContent()) ?? '';
  expect(sidebarText, 'The sidebar must never expose the authenticated email').not.toContain(roleCase.email);
  expect(topbarText, 'The top bar must never expose the authenticated email').not.toContain(roleCase.email);
  await expect(sidebar.getByText(roleCase.role, { exact: true })).toHaveCount(0);
  await expect(topbar.getByText(roleCase.role, { exact: true })).toHaveCount(0);
}

test.describe('Exhaustive route and role qualification', () => {
  test('every Next.js page has an explicit qualification policy', () => {
    expect(discoverPageRoutes(APP_DIR)).toEqual(allDeclaredRoutes());
  });

  test('every public and legacy-login page is reachable without a session', async ({ context }) => {
    test.setTimeout(120_000);
    for (const route of PUBLIC_ROUTES) {
      const routePage = await context.newPage();
      try {
        const response = await routePage.goto(route);
        expect(response?.status(), `${route} must not fail`).toBeLessThan(400);
        await expect(routePage.locator('body')).toBeVisible();
      } finally {
        await routePage.close();
      }
    }
    for (const route of LEGACY_LOGIN_ROUTES) {
      const routePage = await context.newPage();
      try {
        await routePage.goto(route);
        await expect(routePage).toHaveURL(/\/connexion$/, { timeout: CLIENT_REDIRECT_TIMEOUT_MS });
        await expect(routePage.getByRole('heading', { name: 'Connexion FODIP', exact: true })).toBeVisible();
      } finally {
        await routePage.close();
      }
    }
  });

  test('every protected page rejects an unauthenticated browser', async ({ context }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'The shared session guard is engine- and viewport-independent.');
    test.setTimeout(120_000);
    await context.clearCookies();
    const samples = [
      ...SHARED_AUTH_ROUTES,
      ...Object.values(PORTAL_ROUTES).flat().map((route) => route.sample),
    ];
    for (const route of samples) {
      const routePage = await context.newPage();
      try {
        await routePage.goto(route);
        await expect(routePage, `${route} must require authentication`).toHaveURL(
          /\/connexion(?:\?reason=session-expired)?$/,
          { timeout: CLIENT_REDIRECT_TIMEOUT_MS },
        );
      } finally {
        await routePage.close();
      }
    }
  });

  test('every protected API rejects a request without a session', async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'The API guard is engine- and viewport-independent.');
    for (const endpoint of Object.keys(API_READS)) {
      expect.soft((await request.get(endpoint)).status(), `GET ${endpoint}`).toBe(401);
    }
    for (const endpoint of Object.keys(API_WRITES)) {
      expect.soft((await request.post(endpoint, { data: {} })).status(), `POST ${endpoint}`).toBe(401);
    }
  });

  for (const roleCase of ROLE_CASES) {
    test(`${roleCase.role} reaches its authorized pages, shared account pages and is rejected by a forbidden portal`, async ({ page, browser }, testInfo) => {
      test.setTimeout(180_000);

      await login(page, roleCase);
      await expectShellPrivacy(page, roleCase);

      const apiErrors: string[] = [];
      page.on('response', (response) => {
        const url = new URL(response.url());
        if (url.pathname.startsWith('/api/') && response.status() >= 400) {
          apiErrors.push(`${response.status()} ${url.pathname}`);
        }
      });

      const isMobileQualification = testInfo.project.name === 'Pixel 7' || testInfo.project.name === 'iPhone 14';
      const routes = isMobileQualification
        ? PORTAL_ROUTES[roleCase.portal].filter((route) =>
            (route.expected ?? route.sample) === roleCase.home || route.source === roleCase.mobileRoute)
        : PORTAL_ROUTES[roleCase.portal];

      if (isMobileQualification) {
        const mobileNav = page.locator('nav[aria-label^="Navigation mobile"]');
        await expect(mobileNav).toBeVisible();
        await expect(mobileNav.locator(':scope > a, :scope > button')).toHaveCount(4);
        await expect(mobileNav.getByRole('button', { name: 'Plus de navigation' })).toBeVisible();
      }

      for (const route of routes) await expectHealthyPage(page, route, apiErrors);

      await page.goto('/profil');
      await expect(page).toHaveURL(/\/profil$/);
      await expect(page.getByRole('heading', { name: 'Mon profil' })).toBeVisible();
      await expect(page.getByTestId('profile-email')).toHaveText(roleCase.email);
      await expect(page.getByTestId('profile-roles')).toContainText(roleCase.roleLabel);
      await expectAccountPageVisuals(page, '/profil');

      if (roleCase.canReadNotifications !== false) {
        await page.goto('/notifications');
        await expect(page).toHaveURL(/\/notifications$/);
        await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
        await expectAccountPageVisuals(page, '/notifications');
      }

      if (!isMobileQualification) {
        await page.goto('/mes-donnees');
        await expect(page).toHaveURL(/\/mes-donnees$/);
        await expect(page.getByRole('heading', { name: 'Mes données personnelles' })).toBeVisible();
        await expectAccountPageVisuals(page, '/mes-donnees');
      }

      expect(apiErrors, `${roleCase.role} must not receive failing API responses on authorized/shared pages`).toEqual([]);

      await page.goto(roleCase.forbidden);
      await expect(page, `${roleCase.role} must be redirected away from ${roleCase.forbidden}`).toHaveURL(pathPattern(roleCase.home));

      // Indépendant du moteur et de la taille d'écran : une seule exécution suffit.
      if (testInfo.project.name === 'chromium') {
        if (roleCase.role !== 'SUPER_ADMIN') await expectApiBoundaries(page, roleCase.role);
        if (roleCase.role === 'AUDITEUR') await expectAuditJourney(page);
      }
      await expectVisibleFailure(page, roleCase, browser);
    });
  }
});

import { expect, type Page, test } from '@playwright/test';

async function login(page: Page, email: string, home: RegExp) {
  await page.goto('/connexion');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mot de passe').fill('FodipDemo2026!');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(home);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('a company shares synthetic totals, the agent reads them, then the company withdraws', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  await login(page, 'qualification-pme@fodip.local', /\/entrepreneur$/);
  await page.goto('/entrepreneur/tresorerie');

  await page.getByLabel('Mois (AAAA-MM)').fill('2026-01');
  for (const [label, value] of [['Solde de début', '1 000 000'], ['Encaissements', '500 000,50'], ['Décaissements', '200 000'], ['Solde de fin', '1 300 000']]) {
    await page.getByLabel(`${label} (GNF)`).fill(value);
  }
  await page.getByRole('button', { name: 'Enregistrer le mois' }).click();
  await expect(page.getByText(/doit être égal au solde de fin/)).toBeVisible();
  await page.getByLabel('Solde de fin (GNF)').fill('1 300 000,50');
  await page.getByRole('button', { name: 'Enregistrer le mois' }).click();
  await expect(page.getByRole('row').filter({ hasText: '2026-01' })).toContainText('1 300 000,50');

  await page.getByLabel('J’autorise cette lecture pour mon entreprise').check();
  await page.getByRole('button', { name: 'Autoriser le partage' }).click();
  await page.getByRole('button', { name: 'Lire mes totaux' }).click();
  const shared = (target: Page) => target.getByRole('row').filter({ hasText: 'Kora Finance (données fictives)' });
  await expect(shared(page)).toHaveCount(6);

  const agent = await browser.newContext({ baseURL });
  try {
    const agentPage = await agent.newPage();
    await login(agentPage, 'qualification-agent@fodip.local', /\/agent\/tableau-de-bord$/);
    await agentPage.goto('/agent/dossiers/60000000-0000-4000-8000-000000000008');
    await agentPage.getByRole('button', { name: 'Afficher la trésorerie' }).click();
    await expect(shared(agentPage)).toHaveCount(6);

    await page.getByRole('button', { name: 'Retirer mon accord' }).click();
    await expect(page.getByText('Partage retiré. Les totaux reçus ont été supprimés.')).toBeVisible();
    await agentPage.reload();
    await agentPage.getByRole('button', { name: 'Afficher la trésorerie' }).click();
    await expect(agentPage.getByRole('row').filter({ hasText: 'Saisie par la PME' }).first()).toBeVisible();
    await expect(shared(agentPage)).toHaveCount(0);
  } finally {
    await agent.close();
  }
});

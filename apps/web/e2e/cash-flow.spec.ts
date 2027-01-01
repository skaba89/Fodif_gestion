import { expect, type Locator, type Page, test } from '@playwright/test';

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
  // Invented figures stand out from the manual ones, and stay announced once the agreement is given.
  const invented = (target: Page) => target.getByRole('note').filter({ hasText: 'Données fictives.' });
  const background = (row: Locator) => row.evaluate((element) => getComputedStyle(element).backgroundColor);
  await expect(invented(page)).toBeVisible();
  await expect(page.getByText('Démonstration : les chiffres sont fictifs')).toBeVisible();
  const manual = page.getByRole('row').filter({ hasText: 'Saisie par la PME' }).first();
  await expect(manual).not.toContainText('fictives');
  expect(await background(shared(page).first())).not.toBe(await background(manual));

  const agent = await browser.newContext({ baseURL });
  try {
    const agentPage = await agent.newPage();
    await login(agentPage, 'qualification-agent@fodip.local', /\/agent\/tableau-de-bord$/);
    await agentPage.goto('/agent/dossiers/60000000-0000-4000-8000-000000000008');
    await agentPage.getByRole('button', { name: 'Afficher la trésorerie' }).click();
    await expect(shared(agentPage)).toHaveCount(6);
    await expect(invented(agentPage)).toBeVisible();

    await page.getByRole('button', { name: 'Retirer mon accord' }).click();
    await expect(page.getByText('Partage retiré. Les totaux reçus ont été supprimés.')).toBeVisible();
    await agentPage.reload();
    await agentPage.getByRole('button', { name: 'Afficher la trésorerie' }).click();
    await expect(agentPage.getByRole('row').filter({ hasText: 'Saisie par la PME' }).first()).toBeVisible();
    await expect(shared(agentPage)).toHaveCount(0);
    await expect(invented(agentPage)).toHaveCount(0);

    // Same two sessions: nothing is published without an agreement and a human check.
    // Short suffix: a long number in a title is refused, like a phone number.
    const title = `Sachets alimentaires ${Date.now() % 100_000}`;
    await page.goto('/entrepreneur/annuaire');
    await page.getByLabel('Titre').fill(title);
    await page.getByLabel('Activité concernée').selectOption('APPROVISIONNEMENT');
    await page.getByLabel('Adresse e-mail professionnelle de contact').fill('contact@pme-demo.example');
    await page.getByLabel(/^Description/).fill('Fabrication fictive. Appelez le 620 00 00 00.');
    await page.getByLabel(/J’accepte que ce texte/).check();
    await page.getByRole('button', { name: 'Envoyer au contrôle' }).click();
    await expect(page.getByText(/Retirez les numéros de téléphone/)).toBeVisible();
    await page.getByLabel(/^Description/).fill('Fabrication fictive de sachets alimentaires.');
    await page.getByRole('button', { name: 'Envoyer au contrôle' }).click();
    const mine = page.getByTestId('directory-own').filter({ hasText: title });
    await expect(mine).toContainText('En attente de contrôle');
    const need = page.getByTestId('directory-result').filter({ hasText: 'Emballages pour fruits séchés' });
    await need.getByRole('button', { name: 'Proposer mon entreprise' }).click();
    await expect(page.getByText('Publiez d’abord la fiche de votre entreprise')).toBeVisible();

    await agentPage.goto('/agent/annuaire');
    await agentPage.getByTestId('directory-pending').filter({ hasText: title }).getByRole('button', { name: 'Publier' }).click();
    await expect(agentPage.getByText('Publication mise en ligne.')).toBeVisible();

    await need.getByRole('button', { name: 'Proposer mon entreprise' }).click();
    const relation = page.getByTestId('directory-relation').filter({ hasText: 'Emballages pour fruits séchés' });
    await expect(relation).toContainText('En attente de réponse');
    await expect(page.getByText('achats@kindia-fruits.example')).toHaveCount(0);
    await page.reload();
    await mine.getByRole('button', { name: `Retirer : ${title}` }).click();
    await expect(mine).toContainText('Retirée');
    await expect(relation).toHaveCount(0);
  } finally {
    await agent.close();
  }
});

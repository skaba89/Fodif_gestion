import { expect, type Page, test } from '@playwright/test';

/** Synthetic guarantee of seed 006. Qualification accounts only, one login each. */
async function login(page: Page, email: string, home: RegExp) {
  await page.goto('/connexion');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mot de passe').fill('FodipDemo2026!');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(home);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('a bank claims a guarantee, then the Direction decides it and needs a second person to go further', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const reference = `APPEL-${Date.now()}`;
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

  const bank = await browser.newContext({ baseURL });
  try {
    const bankPage = await bank.newPage();
    await login(bankPage, 'qualification-partenaire@fodip.local', /\/partenaire\/tableau-de-bord$/);
    await bankPage.goto('/partenaire/garanties');
    const guarantee = bankPage.getByTestId('guarantee').filter({ hasText: 'GAR-DEMO-000001' });
    await expect(guarantee).toBeVisible();
    await expect(guarantee.getByRole('button', { name: /libération/ })).toHaveCount(0);
    await guarantee.getByText('Déclarer un appel en garantie').click();
    await guarantee.getByLabel('Référence de la banque').fill(reference);
    await guarantee.getByLabel('Date du défaut').fill(yesterday);
    await guarantee.getByLabel('Montant réclamé (GNF)').fill('1000000.50');
    await guarantee.getByLabel('Motif de l’appel').fill('Défaut synthétique');
    await guarantee.getByRole('button', { name: 'Déclarer l’appel' }).click();
    await expect(guarantee.getByTestId('guarantee-claim').filter({ hasText: reference })).toContainText('À décider');
  } finally {
    await bank.close();
  }

  await login(page, 'qualification-direction@fodip.local', /\/direction\/tableau-de-bord$/);
  await page.goto('/direction/garanties');
  const claim = page.getByTestId('guarantee-claim').filter({ hasText: reference });
  await claim.getByLabel('Montant accepté (GNF)').fill('600000.25');
  await claim.getByLabel('Motif de la décision').fill('Part justifiée');
  await claim.getByRole('button', { name: 'Accepter l’appel' }).click();
  await expect(claim).toContainText('Accepté');

  await claim.getByText('Enregistrer une indemnité ou un recouvrement').click();
  await claim.getByLabel('Montant de l’opération (GNF)').fill('600000.25');
  await claim.getByLabel('Date de l’opération').fill(yesterday);
  await claim.getByLabel('Référence de l’opération').fill(`IND-${reference}`);
  await claim.getByRole('button', { name: 'Enregistrer l’opération' }).click();
  await claim.getByRole('button', { name: `Valider l’opération IND-${reference}` }).click();
  await expect(page.getByText('La validation doit être réalisée par un second acteur Direction')).toBeVisible();

  // A new guarantee: its author cannot engage it, but can withdraw it.
  const source = `Convention ${reference}`;
  await page.getByLabel('Dossier approuvé').selectOption('60000000-0000-4000-8000-000000000092');
  await page.getByLabel('Banque prêteuse').selectOption({ index: 1 });
  await page.getByLabel('Montant du prêt (GNF)').fill('99999999.99');
  await page.getByLabel('Quotité garantie (%)').fill('33.33');
  await page.getByLabel('Convention ou décision source').fill(source);
  await page.getByLabel('Date d’effet').fill('2027-01-01');
  await page.getByLabel('Échéance').fill('2028-01-01');
  await page.getByRole('button', { name: 'Proposer la garantie' }).click();
  const proposal = page.getByTestId('guarantee').filter({ hasText: source });
  await expect(proposal).toContainText('Proposée');
  await proposal.getByLabel(/^Motif/).fill('Essai synthétique');
  await proposal.getByRole('button', { name: /^Engager/ }).click();
  await expect(page.getByText('L’engagement doit être décidé par un second acteur Direction')).toBeVisible();
  await proposal.getByRole('button', { name: /^Refuser/ }).click();
  await expect(proposal).toContainText('Refusée');

  // Same session: the engaged guarantee is part of the portfolio exposure.
  await page.goto('/direction/risques');
  await expect(page.getByRole('heading', { name: /^Exposition brute : [1-9]/ })).toBeVisible();
  await page.getByLabel('Seuil (%)').fill('0.01');
  await page.getByLabel('Décision source').fill(source);
  await page.getByRole('button', { name: 'Proposer le seuil' }).click();
  await page.getByRole('button', { name: `Valider le seuil ${source}` }).click();
  await expect(page.getByText('Le seuil doit être validé par un second acteur Direction')).toBeVisible();
  await expect(page.getByTestId('risk-alert')).toHaveCount(0);
  await page.getByRole('button', { name: `Refuser le seuil ${source}` }).click();
  await expect(page.getByTestId('risk-threshold').filter({ hasText: source })).toHaveCount(0);
  await page.getByLabel('Perte supposée (%)').fill('100');
  await page.getByRole('button', { name: 'Calculer' }).click();
  await expect(page.getByText('Scénario calculé.')).toBeVisible();
  await page.getByRole('button', { name: 'Figer un instantané' }).click();
  await expect(page.getByTestId('risk-snapshot').first()).toBeVisible();

  // Same session: totals, detail, export and the control against the transaction tables.
  await page.goto('/direction/indicateurs');
  await expect(page.getByTestId('indicator-control').filter({ hasText: 'Montant décaissé' })).toContainText('concordant');
  await expect(page.getByTestId('indicator-EXPOSITION_GARANTIE')).toContainText(/[1-9]/);
  await page.getByRole('button', { name: 'Détail : Montant décaissé' }).click();
  await expect(page.getByRole('region', { name: 'Détail de l’indicateur' })).toContainText(/[1-9]\d* ligne\(s\), page 1/);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Exporter en CSV' }).click();
  expect((await download).suggestedFilename()).toBe('indicateur-decaisse.csv');
  await page.getByLabel('Du', { exact: true }).fill('2001-01-01');
  await page.getByLabel('Au', { exact: true }).fill('2001-12-31');
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await expect(page.getByTestId('rate-REGLEMENT')).toContainText('non calculable');

  await page.goto('/direction/scoring');
  await expect(page.getByTestId('scoring-count')).toHaveText(/^[1-9]\d*$/);
  await expect(page.getByRole('region', { name: 'Écarts entre groupes' })).toContainText('Genre du dirigeant principal');
});

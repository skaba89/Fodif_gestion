import { expect, test } from '@playwright/test';

/** Synthetic statement. Uses the qualification account to keep direction@'s login budget. */
test('Direction imports a statement, cannot control its own import and rejects it', async ({ page }) => {
  await page.goto('/connexion');
  await page.getByLabel('Email').fill('qualification-direction@fodip.local');
  await page.getByLabel('Mot de passe').fill('FodipDemo2026!');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/direction\/tableau-de-bord$/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.goto('/direction/rapprochements');

  const name = `releve-${Date.now()}.csv`;
  const header = 'reference;date_operation;date_valeur;sens;montant;libelle';
  const upload = async (rows: string[]) => {
    await page.getByLabel('Banque du relevé').selectOption({ index: 1 });
    await page.getByLabel('Fichier CSV').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from([header, ...rows].join('\n'), 'utf8') });
    await page.getByRole('button', { name: 'Importer le relevé' }).click();
  };

  await upload([`${name}-1;2026-12-01;;DEBIT;1 500;Espace refusé`]);
  await expect(page.getByText(/Ligne 2 : montant invalide/)).toBeVisible();
  await expect(page.getByTestId('statement-import').filter({ hasText: name })).toHaveCount(0);

  await page.getByLabel('Banque du relevé').selectOption({ index: 1 });
  await page.getByLabel('Fichier CSV').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(`${header}\n${name}-1;2026-12-01;;DEBIT;1500;Débit`, 'latin1') });
  await page.getByRole('button', { name: 'Importer le relevé' }).click();
  await expect(page.getByText(/Ligne 2 : caractères illisibles, enregistrez le fichier en UTF-8/)).toBeVisible();
  await expect(page.getByTestId('statement-import').filter({ hasText: name })).toHaveCount(0);

  await upload([`${name}-1;2026-12-01;;DEBIT;1500,50;Débit synthétique`, `${name}-2;2026-12-02;;CREDIT;700;`]);
  const card = page.getByTestId('statement-import').filter({ hasText: name });
  await expect(card).toContainText('En contrôle');
  await expect(page.getByTestId('statement-detail').getByRole('row')).toHaveCount(3);
  // The exact decimal string, cents included: no float in between.
  await expect(card).toContainText('débit 1 500,50 GNF · crédit 700 GNF');

  await page.getByRole('button', { name: 'Intégrer les mouvements' }).click();
  await expect(page.getByText('Le contrôle doit être réalisé par un second acteur Direction.')).toBeVisible();

  await page.getByLabel('Motif du rejet').fill('Relevé de test synthétique');
  await page.getByRole('button', { name: 'Rejeter l’import' }).click();
  await expect(card).toContainText('Rejeté');
});

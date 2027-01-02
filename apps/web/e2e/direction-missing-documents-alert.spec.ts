import { expect, test } from '@playwright/test';

const DEMO_PASSWORD = 'FodipDemo2026!';

test.describe('Cockpit Direction - complétude documentaire', () => {
  test('affiche une alerte réelle quand des dossiers engagés ont des pièces obligatoires manquantes', async ({ page }) => {
    const login = await page.request.post('/api/session/login', {
      data: { email: 'direction@fodip.local', password: DEMO_PASSWORD },
    });
    expect(login.ok(), 'Direction demo session login').toBeTruthy();

    await page.goto('/direction/tableau-de-bord');
    await expect(page.getByRole('heading', { name: 'Vue d’ensemble du portefeuille FODIP' })).toBeVisible();
    await expect(page.getByText('Dossiers avec pièces obligatoires manquantes', { exact: true })).toBeVisible();
    await expect(page.getByText(/pièce\(s\) obligatoire\(s\) encore manquante\(s\)/)).toBeVisible();
  });
});

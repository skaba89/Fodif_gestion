import { expect, test } from '@playwright/test';

const PASSWORD = 'FodipDemo2026!';

test.describe('Espace Administration institutionnel', () => {
  test('pilote les comptes et expose la trace administrative', async ({ page, browser, baseURL }) => {
    await page.goto('/connexion');
    await page.getByLabel('Email').fill('admin@fodip.local');
    await page.getByLabel('Mot de passe').fill(PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(/\/administration\/tableau-de-bord$/);
    await expect(page.getByRole('heading', { name: 'Tableau de bord Administration' })).toBeVisible();
    await expect(page.getByText('Comptes actifs', { exact: true })).toBeVisible();

    const workspaceWidth = await page.locator('#main-content > main').evaluate((main) => {
      const parent = main.parentElement;
      return {
        main: main.getBoundingClientRect().width,
        parent: parent?.getBoundingClientRect().width ?? 0,
      };
    });
    const expectedWorkspaceWidth = Math.min(Math.max(0, workspaceWidth.parent - 48), 1520);
    expect(workspaceWidth.main, 'Administration should use the available desktop workspace width').toBeGreaterThanOrEqual(expectedWorkspaceWidth - 2);

    const email = `qualification-admin-workspace-${Date.now()}@fodip.local`;
    const created = await page.request.post('/api/administration/users', { data: {
      email, nom: 'Qualification', prenom: 'Administration', password: 'Qualification2026!', roles: ['ANALYSTE'],
    } });
    expect(created.ok(), await created.text()).toBeTruthy();
    const user = await created.json() as { id: string };

    try {
      await page.goto('/administration/utilisateurs');
      await page.getByLabel('Rechercher un compte').fill(email);
      const row = page.getByRole('row', { name: new RegExp(email) });
      await expect(row).toContainText('Jamais connecté');

      // Le tableau défile volontairement sur petit écran ; il doit tenir en entier sur ordinateur.
      if ((page.viewportSize()?.width ?? 1280) >= 1280) {
        const accountTableRegion = page.getByRole('region', { name: 'Tableau, défilement horizontal sur petit écran' });
        const tableOverflow = await accountTableRegion.evaluate((region) => ({
          clientWidth: region.clientWidth,
          scrollWidth: region.scrollWidth,
        }));
        expect(tableOverflow.scrollWidth, 'Desktop account governance table should fit without persistent horizontal scrolling').toBeLessThanOrEqual(tableOverflow.clientWidth + 1);
      }

      // Retirer le rôle PME efface aussitôt le rattachement à l'entreprise.
      const enterprise = row.getByLabel(`Entreprise PME de ${email}`);
      await expect(enterprise).toBeDisabled();
      await row.locator('summary').click();
      const pmeRole = row.getByRole('group', { name: `Rôles de ${email}` }).getByRole('checkbox', { name: /PME/ });
      await pmeRole.check();
      await enterprise.selectOption({ index: 1 });
      await expect(enterprise).not.toHaveValue('');
      await pmeRole.uncheck();
      await expect(enterprise).toHaveValue('');
      await expect(enterprise).toBeDisabled();

      // Désactiver un compte coupe sa session déjà ouverte, sans attendre son expiration.
      // Compte PME : un rôle interne ouvrirait d'abord l'enrôlement MFA, couvert par mfa.spec.ts.
      const pmeEmail = `qualification-revocation-${Date.now()}@fodip.local`;
      const pmeCreated = await page.request.post('/api/administration/users', { data: {
        email: pmeEmail, nom: 'Révocation', prenom: 'Qualification', password: 'Qualification2026!', roles: ['PME'],
        entrepriseId: '30000000-0000-4000-8000-000000000001',
      } });
      expect(pmeCreated.ok(), await pmeCreated.text()).toBeTruthy();
      const pmeUser = await pmeCreated.json() as { id: string };
      const revoked = await browser.newContext({ baseURL });
      try {
        const session = await revoked.newPage();
        await session.goto('/connexion');
        await session.getByLabel('Email').fill(pmeEmail);
        await session.getByLabel('Mot de passe').fill('Qualification2026!');
        await session.getByRole('button', { name: 'Se connecter' }).click();
        await expect(session).toHaveURL(/\/entrepreneur$/);
        await expect(session.getByRole('heading', { level: 1 }).first()).toBeVisible();

        const disabled = await page.request.patch(`/api/administration/users/${pmeUser.id}`, { data: { actif: false } });
        expect(disabled.ok(), await disabled.text()).toBeTruthy();
        expect((await session.request.get('/api/pme/dossiers')).status()).toBe(401);
        await session.goto('/entrepreneur/suivi');
        await expect(session).toHaveURL(/\/connexion\?reason=session-expired$/, { timeout: 15_000 });
      } finally {
        await revoked.close();
        await page.request.patch(`/api/administration/users/${pmeUser.id}`, { data: { actif: false } }).catch(() => undefined);
      }

      await page.goto('/administration/journal');
      await page.getByLabel('Action', { exact: true }).selectOption('CREATE_USER');
      await page.getByRole('button', { name: 'Filtrer' }).click();
      const auditSurface = (page.viewportSize()?.width ?? 1280) < 768
        ? page.getByRole('list', { name: 'Journal des actions d’administration — vue mobile' })
        : page.getByRole('table', { name: 'Journal des actions d’administration' });
      await expect(auditSurface).toContainText('Create user');
    } finally {
      await page.request.patch(`/api/administration/users/${user.id}`, { data: { actif: false } }).catch(() => undefined);
    }
  });
});

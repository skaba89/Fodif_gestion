import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { useNeutralBrand } from './neutral-brand';

test('the identity stays unchanged unless the server asks for the neutral one', async ({ request }) => {
  const response = await request.get('/brand.css');
  expect(response.headers()['content-type']).toContain('text/css');
  expect(await response.text()).toBe('');
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the neutral DSIG identity replaces the FODIP logo and stays readable (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await useNeutralBrand(page);
    for (const path of ['/', '/connexion', '/mentions-legales']) {
      await page.goto(path);
      const logo = page.locator('img[data-brand="dsig"]:visible').first();
      await expect(logo).toBeVisible();
      await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await expect(page.locator('strong [data-brand="dsig"]:visible').first()).toHaveText('DSIG');
      await expect(page.locator('[data-brand="fodip"]:visible')).toHaveCount(0);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').map(({ id, nodes }) => `${path} ${id}: ${nodes.map(({ target, any }) => `${target} ${any[0]?.message}`).join(' | ')}`)).toEqual([]);
    }
  });
}

import { expect, test } from '@playwright/test';

/** Run by a real page in every engine: each browser writes its own Origin header, cookies and navigation. */
test.describe('BFF CSRF boundary', () => {
  test('rejects a form posted from another site', async ({ page, baseURL }) => {
    const attacker = 'http://site-tiers.example/';
    await page.route(attacker, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<form method="post" enctype="text/plain" action="${new URL('/api/session/login', baseURL).href}"><input name="email" value="victime"></form>`,
    }));
    await page.goto(attacker);
    const answer = page.waitForResponse((response) => response.url().endsWith('/api/session/login'));
    await page.evaluate(() => document.querySelector('form')!.submit());
    expect((await answer).status()).toBe(403);
    expect(await page.context().cookies(baseURL)).toEqual([]);
  });

  test('rejects a mutation carrying a foreign Origin', async ({ request }) => {
    const response = await request.post('/api/session/login', {
      headers: { origin: 'https://attacker.example', 'sec-fetch-site': 'cross-site' },
      data: { email: 'victim@example.org', password: 'not-forwarded' },
    });
    expect(response.status()).toBe(403);
    await expect(response.json()).resolves.toEqual({ message: 'Requête refusée par la protection CSRF.' });
  });

  test('serves the browser security baseline without framework disclosure', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.ok()).toBeTruthy();
    const headers = await response!.allHeaders();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['strict-transport-security']).toContain('max-age=31536000');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['x-powered-by']).toBeUndefined();
  });

  test('moves the OIDC delivery token into HttpOnly state before React loads', async ({ page, request }) => {
    const response = await request.get('/api/session/oidc/callback?token=fake.header.signature', { maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers().location).toMatch(/\/connexion\?oidc=continue$/);
    expect(response.headers().location).not.toContain('fake.header.signature');
    expect(response.headers()['set-cookie']).toContain('HttpOnly');
    expect(response.headers()['set-cookie']).toMatch(/samesite=strict/i);
    expect(response.headers()['referrer-policy']).toBe('no-referrer');

    await page.goto('/api/session/oidc/callback?token=fake.header.signature');
    await expect(page).toHaveURL(/\/connexion/);
    expect(page.url()).not.toContain('fake.header.signature');
    expect(await page.evaluate(() => document.cookie)).not.toContain('fake.header.signature');
  });

  test('keeps the access token out of reach of the page after a login', async ({ page }) => {
    await page.goto('/connexion');
    const login = await page.evaluate(async () => {
      const response = await fetch('/api/session/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'qualification-pme@fodip.local', password: 'FodipDemo2026!' }),
      });
      return { ok: response.ok, payload: await response.json(), cookie: document.cookie };
    });
    expect(login.ok).toBeTruthy();
    expect(login.payload.accessToken).toBeUndefined();
    expect(login.payload.user?.roles).toContain('PME');
    const cookies = await page.context().cookies();
    const session = cookies.filter(({ httpOnly }) => httpOnly);
    expect(session.length).toBeGreaterThan(0);
    for (const { name, sameSite } of session) {
      expect(sameSite, name).toBe('Strict');
      expect(login.cookie).not.toContain(name);
    }
  });
});

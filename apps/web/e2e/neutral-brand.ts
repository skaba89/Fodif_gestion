import type { Page } from '@playwright/test';
import { DSIG_BRAND_CSS } from '../lib/dsig-brand';

/** What the server answers with BRAND_MODE=dsig, without restarting the shared stack. */
export async function useNeutralBrand(page: Page) {
  await page.route('**/brand.css', (route) => route.fulfill({ contentType: 'text/css', body: DSIG_BRAND_CSS }));
}

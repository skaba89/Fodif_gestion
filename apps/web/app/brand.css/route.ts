import { DSIG_BRAND_CSS } from '../../lib/dsig-brand';

// Read at request time, like /api/config: the same image serves both identities.
export const dynamic = 'force-dynamic';

export function GET() {
  return new Response(process.env.BRAND_MODE === 'dsig' ? DSIG_BRAND_CSS : '', {
    headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

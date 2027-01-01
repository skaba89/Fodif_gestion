import { proxyWithSession } from '../../../../../lib/backend';

export async function GET() {
  return proxyWithSession('/bank-reconciliations/imports');
}

export async function POST(request: Request) {
  return proxyWithSession('/bank-reconciliations/imports', { method: 'POST', body: await request.text() });
}

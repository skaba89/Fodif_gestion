import { proxyWithSession } from '../../../../../../lib/backend';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return proxyWithSession(`/guarantees/partner/${encodeURIComponent(id)}/claims`, { method: 'POST', body: await request.text() });
}

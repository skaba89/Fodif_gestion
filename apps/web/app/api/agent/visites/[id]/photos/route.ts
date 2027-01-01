import { proxyWithSession } from '../../../../../../lib/backend';

// Passed on as received: the API checks the rights before it reads the form.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const headers = { 'content-type': request.headers.get('content-type') ?? 'application/octet-stream' };
  return proxyWithSession(`/field-visits/${encodeURIComponent(id)}/photos`, { method: 'POST', headers, body: await request.arrayBuffer() });
}

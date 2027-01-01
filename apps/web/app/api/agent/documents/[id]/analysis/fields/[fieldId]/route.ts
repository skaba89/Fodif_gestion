import { proxyWithSession } from '../../../../../../../../lib/backend';

export async function POST(request: Request, context: { params: Promise<{ id: string; fieldId: string }> }) {
  const { id, fieldId } = await context.params;
  return proxyWithSession(`/documents/${encodeURIComponent(id)}/analysis/fields/${encodeURIComponent(fieldId)}`, {
    method: 'POST',
    body: await request.text(),
  });
}

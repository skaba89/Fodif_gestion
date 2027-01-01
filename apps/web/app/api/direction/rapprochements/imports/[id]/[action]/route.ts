import { NextResponse } from 'next/server';
import { proxyWithSession } from '../../../../../../../lib/backend';

export async function POST(request: Request, context: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await context.params;
  if (action !== 'integrate' && action !== 'reject') return NextResponse.json({ message: 'Action inconnue' }, { status: 404 });
  return proxyWithSession(`/bank-reconciliations/imports/${encodeURIComponent(id)}/${action}`, {
    method: 'POST', body: (await request.text()) || undefined,
  });
}

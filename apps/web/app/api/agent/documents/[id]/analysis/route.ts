import { proxyWithSession } from '../../../../../../lib/backend';

type Context = { params: Promise<{ id: string }> };
const path = async (context: Context) => `/documents/${encodeURIComponent((await context.params).id)}/analysis`;

export async function GET(_request: Request, context: Context) {
  return proxyWithSession(await path(context));
}

export async function POST(_request: Request, context: Context) {
  return proxyWithSession(await path(context), { method: 'POST' });
}

import { proxyWithSession } from '../../../../../lib/backend';

type Context = { params: Promise<{ segments?: string[] }> };

async function path(context: Context) {
  const { segments = [] } = await context.params;
  return ['/directory/review', ...segments.map(encodeURIComponent)].join('/');
}

export async function GET(request: Request, context: Context) {
  return proxyWithSession(`${await path(context)}${new URL(request.url).search}`);
}

export async function POST(request: Request, context: Context) {
  return proxyWithSession(await path(context), { method: 'POST', body: (await request.text()) || undefined });
}

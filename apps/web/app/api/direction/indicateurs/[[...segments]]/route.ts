import { proxyWithSession } from '../../../../../lib/backend';

export async function GET(request: Request, context: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await context.params;
  return proxyWithSession(`${['/analytics/indicators', ...segments.map(encodeURIComponent)].join('/')}${new URL(request.url).search}`);
}

import { parseChainRow } from '@/lib/alerts';
import { deliverRow, getAlertsConfig, secretsMatch } from '@/lib/server/alerts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Goldsky webhook. Goldsky retries 5xx and stops the pipeline on other 4xx,
 * so anything we simply do not care about is acknowledged with 200.
 */
export async function POST(req: Request) {
  const config = getAlertsConfig();
  if (!config) return new Response('Alerts are not configured', { status: 503 });
  if (!secretsMatch(req.headers.get('x-pullcord-secret'), config.webhookSecret)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);
  const rows = (Array.isArray(body) ? body : [body]).map(parseChainRow);

  try {
    let sent = 0;
    for (const row of rows) {
      if (row) sent += await deliverRow(row, config.botToken);
    }
    return Response.json({ ok: true, sent });
  } catch (err) {
    console.warn('[pullcord] alert delivery will be retried:', err instanceof Error ? err.message : err);
    return Response.json({ ok: false }, { status: 503 });
  }
}

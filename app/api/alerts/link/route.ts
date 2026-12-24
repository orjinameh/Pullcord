import {
  chatsForVault,
  createLinkCode,
  getAlertsConfig,
  getAppUrl,
  registerTelegramWebhook,
} from '@/lib/server/alerts';
import { clientIpFromRequest, errorJsonResponse } from '@/lib/server/http';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { verifySessionToken } from '@/lib/server/session-token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Status of a vault's Telegram alerts, or a one-time link to connect a chat. */
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { sessionToken?: string; action?: string };
    const session = verifySessionToken(body.sessionToken);
    if (session.purpose !== 'vault') {
      return Response.json({ ok: false, message: 'Alerts are for your own vault.' }, { status: 403 });
    }

    const config = getAlertsConfig();
    const appUrl = getAppUrl();
    if (!config || !appUrl) return Response.json({ ok: true, available: false });

    const limit = await checkRateLimit('alerts', clientIpFromRequest(req), 60, 30);
    if (!limit.allowed) {
      return Response.json({ ok: false, message: 'Too many requests. Try again in a minute.' }, { status: 429 });
    }

    const chats = await chatsForVault(session.vaultId);
    if (body.action !== 'link') return Response.json({ ok: true, available: true, chats: chats.length });

    await registerTelegramWebhook(config.botToken, appUrl);
    const code = await createLinkCode(session.vaultId);
    return Response.json({
      ok: true,
      available: true,
      chats: chats.length,
      url: `https://t.me/${config.botUsername}?start=${code}`,
    });
  } catch (error) {
    return errorJsonResponse(error);
  }
}

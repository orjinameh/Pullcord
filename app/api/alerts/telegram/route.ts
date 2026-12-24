import { getAlertsConfig, isTelegramRequest, redeemLinkCode, sendTelegram, unlinkChat } from '@/lib/server/alerts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REPLIES = {
  linked: '✅ Connected. You will get a message here when money moves from this vault or its keys change. Send /stop to turn alerts off.',
  expired: 'That link has expired or was already used. Get a new one from your PullCord vault.',
  full: 'This vault already has the maximum number of connected chats.',
  stopped: 'Alerts are off for this chat.',
  help: 'Open your vault in PullCord and tap "Get Telegram alerts" to connect this chat.',
};

/** Receives messages sent to the bot. */
export async function POST(req: Request) {
  const config = getAlertsConfig();
  if (!config || !isTelegramRequest(req, config.botToken)) {
    return new Response('Unauthorized', { status: 401 });
  }

  const update = (await req.json().catch(() => null)) as {
    message?: { text?: string; chat?: { id?: number; type?: string } };
  } | null;
  const text = update?.message?.text?.trim() ?? '';
  const chat = update?.message?.chat;
  if (!chat?.id || chat.type !== 'private') return Response.json({ ok: true });

  const chatId = String(chat.id);
  const [command, code] = text.split(/\s+/);
  let reply = REPLIES.help;
  if (command === '/stop') {
    await unlinkChat(chatId);
    reply = REPLIES.stopped;
  } else if (command === '/start' && code && /^[A-Za-z0-9_-]{16,64}$/.test(code)) {
    reply = REPLIES[await redeemLinkCode(code, chatId)];
  }
  await sendTelegram(config.botToken, chatId, reply);
  return Response.json({ ok: true });
}

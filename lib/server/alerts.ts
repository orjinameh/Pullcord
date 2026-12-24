import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { scValToNative } from '@stellar/stellar-sdk';
import { formatAlert, type ChainRow, type VaultEvent } from '@/lib/alerts';
import { explorerTxUrl, getTestUsdcContractId, getUpstashConfig } from './config';
import { server } from './stellar';

const LINK_TTL_SECS = 600;
const SENT_TTL_SECS = 7 * 24 * 3600;
export const MAX_CHATS_PER_VAULT = 5;
// Stellar RPC keeps about 7 days of events (~120k ledgers).
const RPC_EVENT_WINDOW = 100_000;

export function getAlertsConfig() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '');
  const webhookSecret = process.env.GOLDSKY_WEBHOOK_SECRET?.trim();
  if (!botToken || !botUsername || !webhookSecret || !getUpstashConfig()) return null;
  return { botToken, botUsername, webhookSecret };
}

export function getAppUrl(): string | null {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (host) return `https://${host}`;
  const url = process.env.APP_URL?.trim().replace(/\/$/, '');
  return url && url.startsWith('https://') ? url : null;
}

export function secretsMatch(given: string | null, expected: string): boolean {
  const a = Buffer.from(given ?? '');
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function redis<T>(...command: (string | number)[]): Promise<T> {
  const cfg = getUpstashConfig();
  if (!cfg) throw new Error('Upstash is not configured');
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
  return ((await res.json()) as { result: T }).result;
}

const vaultKey = (vaultId: string) => `pullcord:alerts:vault:${vaultId}`;
const chatKey = (chatId: string) => `pullcord:alerts:chat:${chatId}`;
const codeKey = (code: string) => `pullcord:alerts:code:${code}`;

export function chatsForVault(vaultId: string): Promise<string[]> {
  return redis<string[]>('SMEMBERS', vaultKey(vaultId));
}

export async function createLinkCode(vaultId: string): Promise<string> {
  const code = randomBytes(18).toString('base64url');
  await redis('SET', codeKey(code), vaultId, 'EX', LINK_TTL_SECS);
  return code;
}

/** Binds a chat to the vault behind a one-time code. */
export async function redeemLinkCode(code: string, chatId: string): Promise<'linked' | 'expired' | 'full'> {
  const vaultId = await redis<string | null>('GETDEL', codeKey(code));
  if (!vaultId) return 'expired';
  const chats = await chatsForVault(vaultId);
  if (!chats.includes(chatId) && chats.length >= MAX_CHATS_PER_VAULT) return 'full';
  await redis('SADD', vaultKey(vaultId), chatId);
  await redis('SADD', chatKey(chatId), vaultId);
  return 'linked';
}

export async function unlinkChat(chatId: string): Promise<void> {
  const vaults = await redis<string[]>('SMEMBERS', chatKey(chatId));
  for (const vaultId of vaults) await redis('SREM', vaultKey(vaultId), chatId);
  await redis('DEL', chatKey(chatId));
}

function telegramWebhookSecret(botToken: string): string {
  return createHmac('sha256', botToken).update('pullcord-telegram-webhook').digest('hex');
}

export function isTelegramRequest(req: Request, botToken: string): boolean {
  return secretsMatch(req.headers.get('x-telegram-bot-api-secret-token'), telegramWebhookSecret(botToken));
}

function telegramApi(botToken: string, method: string, body: unknown): Promise<Response> {
  return fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
}

export async function registerTelegramWebhook(botToken: string, appUrl: string): Promise<void> {
  const res = await telegramApi(botToken, 'setWebhook', {
    url: `${appUrl}/api/alerts/telegram`,
    secret_token: telegramWebhookSecret(botToken),
    allowed_updates: ['message'],
  });
  if (!res.ok) throw new Error(`Telegram setWebhook failed with HTTP ${res.status}`);
}

export async function sendTelegram(botToken: string, chatId: string, text: string) {
  const res = await telegramApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    link_preview_options: { is_disabled: true },
  });
  return res.status;
}

async function vaultEventsInTx(row: ChainRow): Promise<(VaultEvent & { id: string })[]> {
  const latest = await server.getLatestLedger();
  // RPC can trail the indexer by a moment: throwing makes Goldsky retry.
  if (latest.sequence < row.ledger) throw new Error('RPC has not reached this ledger yet');
  if (latest.sequence - row.ledger > RPC_EVENT_WINDOW) return [];

  const { events } = await server.getEvents({
    startLedger: row.ledger,
    endLedger: row.ledger + 1,
    filters: [{ type: 'contract', contractIds: [row.contractId] }],
    limit: 100,
  });

  return events
    .filter((event) => event.txHash === row.txHash)
    .map((event) => {
      const [name, ...topics] = event.topic.map((topic) => scValToNative(topic));
      return {
        id: event.id,
        name: String(name),
        topics,
        data: (scValToNative(event.value) ?? {}) as Record<string, unknown>,
      };
    });
}

/** Sends alerts for one indexed row. Throws when the delivery should be retried. */
export async function deliverRow(row: ChainRow, botToken: string): Promise<number> {
  const chats = await chatsForVault(row.contractId);
  if (chats.length === 0) return 0;

  let sent = 0;
  for (const event of await vaultEventsInTx(row)) {
    const text = formatAlert(event, {
      vaultId: row.contractId,
      txHash: row.txHash,
      testUsdcContractId: getTestUsdcContractId(),
      appUrl: getAppUrl() ?? '',
      explorerTxUrl: explorerTxUrl(row.txHash),
    });
    if (!text) continue;

    for (const chatId of chats) {
      // Goldsky delivers at least once; send each event to each chat only once.
      const sentKey = `pullcord:alerts:sent:${event.id}:${chatId}`;
      if ((await redis<string | null>('SET', sentKey, '1', 'NX', 'EX', SENT_TTL_SECS)) !== 'OK') continue;
      let status: number;
      try {
        status = await sendTelegram(botToken, chatId, text);
      } catch (err) {
        await redis('DEL', sentKey);
        throw err;
      }
      if (status === 429 || status >= 500) {
        await redis('DEL', sentKey);
        throw new Error(`Telegram HTTP ${status}`);
      }
      // The user blocked the bot: forget the chat instead of retrying forever.
      if (status === 403) await unlinkChat(chatId);
      else if (status === 200) sent += 1;
      else console.warn(`[pullcord] Telegram rejected an alert with HTTP ${status}`);
    }
  }
  return sent;
}

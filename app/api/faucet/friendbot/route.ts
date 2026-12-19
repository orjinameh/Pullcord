import { z } from 'zod';
import { explorerTxUrl } from '@/lib/server/config';
import {
  clientIpFromRequest,
  friendbotAddressLimiter,
  friendbotIpLimiter,
} from '@/lib/server/http';
import { fundWithFriendbot, server } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

const friendbotRequestSchema = z
  .object({
    address: z.string().regex(/^G[A-Z2-7]{55}$/, 'Enter a valid Stellar wallet address.'),
  })
  .strict();

function extractTxHash(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { hash?: unknown };
    if (typeof parsed.hash === 'string' && /^[0-9a-fA-F]{64}$/.test(parsed.hash)) {
      return parsed.hash;
    }
  } catch {
    // non-JSON response
  }
  return null;
}

function extractFriendbotError(body: string, status: number): string {
  try {
    const parsed = JSON.parse(body) as { detail?: unknown; title?: unknown };
    if (typeof parsed.detail === 'string' && parsed.detail.trim()) {
      return parsed.detail.trim();
    }
    if (typeof parsed.title === 'string' && parsed.title.trim()) {
      return parsed.title.trim();
    }
  } catch {
    // plain text body
  }
  const clean = body.trim().slice(0, 180);
  return clean || `Friendbot returned HTTP ${status}.`;
}

export async function POST(req: Request) {
  const ip = clientIpFromRequest(req);
  if (!friendbotIpLimiter.allow(ip)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Too many Friendbot requests from this network right now. Please try again later.',
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { ok: false, errorCode: 'ValidationError', message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const parsed = friendbotRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: parsed.error.issues[0]?.message ?? 'Enter a valid Stellar wallet address.',
      },
      { status: 400 },
    );
  }

  const { address } = parsed.data;
  if (!friendbotAddressLimiter.allow(address)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Too many Friendbot requests for this wallet right now. Please try again later.',
      },
      { status: 429 },
    );
  }

  try {
    const res = await fundWithFriendbot(address, { maxRetries: 2 });
    const alreadyFunded =
      res.status === 400 && /already funded|account already exists|op_add/i.test(res.body);
    const txHash = extractTxHash(res.body);

    if (res.status >= 400 && !alreadyFunded) {
      return Response.json(
        {
          ok: false,
          errorCode: 'FriendbotFailed',
          message: extractFriendbotError(res.body, res.status),
        },
        { status: 502 },
      );
    }

    // Confirm the account is actually visible on Soroban RPC before reporting ready.
    let visible = false;
    for (let i = 0; i < 12; i++) {
      try {
        await server.getAccount(address);
        visible = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    if (!visible) {
      return Response.json(
        {
          ok: false,
          errorCode: 'AccountNotVisibleYet',
          txHash,
          explorerUrl: txHash ? explorerTxUrl(txHash) : null,
          message:
            'Friendbot accepted the request, but your account is not visible on Testnet yet. Wait a few seconds and click Check again.',
        },
        { status: 502 },
      );
    }

    return Response.json({
      ok: true,
      address,
      alreadyFunded,
      txHash,
      explorerUrl: txHash ? explorerTxUrl(txHash) : null,
      message: alreadyFunded
        ? 'Your Testnet account is already funded with test XLM.'
        : 'Funded with test XLM on Stellar Testnet. Your wallet is ready.',
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        errorCode: 'FriendbotFailed',
        message: err instanceof Error ? err.message : 'Friendbot funding failed. Please try again.',
      },
      { status: 502 },
    );
  }
}

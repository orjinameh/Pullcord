import { isSponsorConfigured } from '@/lib/server/config';
import { clientIpFromRequest, errorJsonResponse } from '@/lib/server/http';
import {
  checkDailySponsoredTxBudget,
  checkRateLimit,
  rateLimitResponse,
} from '@/lib/server/rate-limit';
import { relaySubmit } from '@/lib/server/relay';
import { RESCUE_LIMITS, isRescueCall } from '@/lib/server/relay-policy';
import { relaySubmitSchema } from '@/lib/server/schemas';
import { verifySessionToken } from '@/lib/server/session-token';
import { assertSponsorReady } from '@/lib/server/sponsor-guard';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const ip = clientIpFromRequest(req);

  // Coarse flood guard for every relay request. The per-class limits below are tighter.
  const flood = await checkRateLimit('relay-flood-ip', ip, 60, 120);
  if (!flood.allowed) {
    return rateLimitResponse('Rate limit exceeded for this network.', flood.retryAfterSecs);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: 'Request body must be valid JSON',
      },
      { status: 400 },
    );
  }

  const parsed = relaySubmitSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: 'Request validation failed',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }

  // Verify the signed session token BEFORE spending any shared budget, so unauthenticated
  // junk can never use up the daily sponsored-transaction allowance.
  let session: ReturnType<typeof verifySessionToken>;
  try {
    session = verifySessionToken(parsed.data.sessionToken);
  } catch (error) {
    return errorJsonResponse(error);
  }

  if (isRescueCall(parsed.data)) {
    // Rescue path: never blocked by the shared daily budget or the soft low-balance floor.
    if (!isSponsorConfigured()) {
      return Response.json(
        {
          ok: false,
          errorCode: 'SponsorNotConfigured',
          message: 'Live Testnet sponsorship is not configured right now.',
        },
        { status: 503 },
      );
    }
    const ipLimit = await checkRateLimit('relay-rescue-ip', ip, 60, RESCUE_LIMITS.ipPerMinute);
    if (!ipLimit.allowed) {
      return rateLimitResponse('Too many rescue requests from this network.', ipLimit.retryAfterSecs);
    }
    const vaultLimit = await checkRateLimit(
      'relay-rescue-vault',
      session.vaultId,
      3600,
      RESCUE_LIMITS.vaultPerHour,
    );
    if (!vaultLimit.allowed) {
      return rateLimitResponse('Too many rescue requests for this vault.', vaultLimit.retryAfterSecs);
    }
    const globalLimit = await checkRateLimit('relay-rescue-day', 'all', 86_400, RESCUE_LIMITS.globalPerDay);
    if (!globalLimit.allowed) {
      return rateLimitResponse('Daily rescue request limit reached on Testnet.', globalLimit.retryAfterSecs);
    }
  } else {
    const blocked = await assertSponsorReady();
    if (blocked) return blocked;

    const ipLimit = await checkRateLimit('relay-submit-ip', ip, 60, 40);
    if (!ipLimit.allowed) {
      return rateLimitResponse('Rate limit exceeded for this network.', ipLimit.retryAfterSecs);
    }

    const daily = await checkDailySponsoredTxBudget();
    if (!daily.allowed) {
      return rateLimitResponse(
        'Daily sponsored transaction limit reached on Testnet.',
        daily.retryAfterSecs,
      );
    }
  }

  try {
    const proof = await relaySubmit(parsed.data);
    return Response.json(proof);
  } catch (error) {
    return errorJsonResponse(error);
  }
}

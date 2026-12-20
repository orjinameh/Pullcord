import { clientIpFromRequest, errorJsonResponse } from '@/lib/server/http';
import {
  checkDailySponsoredTxBudget,
  checkRateLimit,
  rateLimitResponse,
} from '@/lib/server/rate-limit';
import { relaySubmit } from '@/lib/server/relay';
import { relaySubmitSchema } from '@/lib/server/schemas';
import { assertSponsorReady } from '@/lib/server/sponsor-guard';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = await assertSponsorReady();
  if (blocked) return blocked;

  const ip = clientIpFromRequest(req);
  const ipLimit = await checkRateLimit('relay-submit-ip', ip, 60, 40);
  if (!ipLimit.allowed) {
    return rateLimitResponse(
      'Rate limit exceeded for this network.',
      ipLimit.retryAfterSecs,
    );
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

  const daily = await checkDailySponsoredTxBudget();
  if (!daily.allowed) {
    return rateLimitResponse(
      'Daily sponsored transaction limit reached on Testnet.',
      daily.retryAfterSecs,
    );
  }

  try {
    const proof = await relaySubmit(parsed.data);
    return Response.json(proof);
  } catch (error) {
    return errorJsonResponse(error);
  }
}

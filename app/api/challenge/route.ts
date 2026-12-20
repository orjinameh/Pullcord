import { isSponsorConfigured } from '@/lib/server/config';
import { clientIpFromRequest, generalLimiter } from '@/lib/server/http';
import { issuePowChallenge } from '@/lib/server/pow';
import { rateLimitResponse } from '@/lib/server/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function GET(req: Request) {
  const ip = clientIpFromRequest(req);
  if (!generalLimiter.allow(ip)) {
    return rateLimitResponse('Too many security check requests from this network.', 60);
  }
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
  return Response.json(issuePowChallenge(), {
    headers: { 'cache-control': 'no-store' },
  });
}

import { clientIpFromRequest, errorJsonResponse, strictLimiter } from '@/lib/server/http';
import { relaySubmit } from '@/lib/server/relay';
import { relaySubmitSchema } from '@/lib/server/schemas';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const ip = clientIpFromRequest(req);
  if (!strictLimiter.allow(ip)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Rate limit exceeded for this IP. Try again shortly.',
      },
      { status: 429 },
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

  try {
    const proof = await relaySubmit(parsed.data);
    return Response.json(proof);
  } catch (error) {
    return errorJsonResponse(error);
  }
}

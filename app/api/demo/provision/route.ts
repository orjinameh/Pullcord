import { clientIpFromRequest, errorJsonResponse, strictLimiter } from '@/lib/server/http';
import { provisionDemoSession } from '@/lib/server/provision';
import { provisionRequestSchema } from '@/lib/server/schemas';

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

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      body = JSON.parse(text);
    }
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

  const parsed = provisionRequestSchema.safeParse(body);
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
    const session = await provisionDemoSession(parsed.data);
    return Response.json(session);
  } catch (error) {
    return errorJsonResponse(error);
  }
}

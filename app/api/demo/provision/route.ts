import { clientIpFromRequest, errorJsonResponse } from '@/lib/server/http';
import { verifyPowSubmission } from '@/lib/server/pow';
import { provisionDemoSession } from '@/lib/server/provision';
import {
  checkDailySponsoredTxBudget,
  checkRateLimit,
  rateLimitResponse,
} from '@/lib/server/rate-limit';
import { provisionRequestSchema } from '@/lib/server/schemas';
import { assertSponsorReady } from '@/lib/server/sponsor-guard';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = await assertSponsorReady();
  if (blocked) return blocked;

  const ip = clientIpFromRequest(req);
  const ipLimit = await checkRateLimit('demo-provision-ip', ip, 3600, 10);
  if (!ipLimit.allowed) {
    return rateLimitResponse(
      'Hourly demo session limit reached for this network.',
      ipLimit.retryAfterSecs,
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

  const { pow, ...provisionInput } = parsed.data;
  const powCheck = verifyPowSubmission(pow);
  if (!powCheck.ok) {
    return Response.json(
      {
        ok: false,
        errorCode: powCheck.errorCode,
        message: powCheck.message,
      },
      { status: powCheck.status },
    );
  }

  const daily = await checkDailySponsoredTxBudget();
  if (!daily.allowed) {
    return rateLimitResponse(
      'Daily sponsored transaction limit reached on Testnet.',
      daily.retryAfterSecs,
    );
  }

  if (req.headers.get('accept')?.includes('application/x-ndjson')) {
    return streamProvision(provisionInput);
  }

  try {
    const session = await provisionDemoSession(provisionInput);
    return Response.json(session);
  } catch (error) {
    return errorJsonResponse(error);
  }
}

/** Same work, reported as one JSON line per stage so the demo can show real progress. */
function streamProvision(input: Parameters<typeof provisionDemoSession>[0]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          // The visitor left the page; let the setup finish quietly.
        }
      };
      try {
        const session = await provisionDemoSession(input, (step, total, label) =>
          send({ type: 'stage', step, total, label }),
        );
        send({ type: 'done', session });
      } catch (error) {
        const body = (await errorJsonResponse(error).json()) as Record<string, unknown>;
        send({ ...body, type: 'error' });
      }
      try {
        controller.close();
      } catch {
        // Already closed by the client.
      }
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    },
  });
}

import { clientIpFromRequest, errorJsonResponse, generalLimiter } from '@/lib/server/http';
import {
  parseAddressList,
  vaultStateParamsSchema,
  vaultStateQuerySchema,
} from '@/lib/server/schemas';
import { getVaultState } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(
  req: Request,
  context: { params: Promise<{ contractId: string }> },
) {
  const ip = clientIpFromRequest(req);
  if (!generalLimiter.allow(ip)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Rate limit exceeded for this IP. Try again shortly.',
      },
      { status: 429 },
    );
  }

  const resolvedParams = await context.params;
  const params = vaultStateParamsSchema.safeParse(resolvedParams);
  if (!params.success) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: 'Invalid contractId route parameter',
      },
      { status: 400 },
    );
  }

  const url = new URL(req.url);
  const query = vaultStateQuerySchema.safeParse({
    addresses: url.searchParams.get('addresses') ?? undefined,
  });
  if (!query.success) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: 'Invalid state query',
      },
      { status: 400 },
    );
  }

  let addresses: string[];
  try {
    addresses = parseAddressList(query.data.addresses);
  } catch (err) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: err instanceof Error ? err.message : 'Invalid addresses',
      },
      { status: 400 },
    );
  }

  try {
    const state = await getVaultState(params.data.contractId, addresses);
    return Response.json(state);
  } catch (error) {
    return errorJsonResponse(error);
  }
}

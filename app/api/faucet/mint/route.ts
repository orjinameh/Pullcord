import { Address, nativeToScVal } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { parseTokenAmount } from '@/lib/pullcord/crypto';
import {
  FAUCET_MINT_CAP,
  getTestUsdcContractId,
  isSponsorConfigured,
} from '@/lib/server/config';
import {
  clientIpFromRequest,
  errorJsonResponse,
  faucetAddressLimiter,
  faucetIpLimiter,
} from '@/lib/server/http';
import { invokeContract } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

const faucetSchema = z.object({
  address: z.string().regex(/^G[A-Z2-7]{55}$/, 'Enter a valid Stellar G... address'),
  amount: z.string().optional(),
});

export async function POST(req: Request) {
  if (!isSponsorConfigured()) {
    return Response.json(
      {
        ok: false,
        errorCode: 'SponsorNotConfigured',
        message: 'SPONSOR_SECRET is not configured on the server.',
      },
      { status: 503 },
    );
  }

  const ip = clientIpFromRequest(req);
  if (!faucetIpLimiter.allow(ip)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Hourly faucet limit reached for this network. Try again later.',
      },
      { status: 429 },
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json(
      { ok: false, errorCode: 'ValidationError', message: 'Invalid JSON body' },
      { status: 400 },
    );
  }

  const parsed = faucetSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: parsed.error.issues[0]?.message ?? 'Invalid request',
      },
      { status: 400 },
    );
  }

  if (!faucetAddressLimiter.allow(parsed.data.address)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Hourly test tUSDC faucet limit reached for this wallet address.',
      },
      { status: 429 },
    );
  }

  const tokenId = getTestUsdcContractId();
  if (!tokenId) {
    return Response.json(
      { ok: false, errorCode: 'NotDeployed', message: 'Test token contract is not deployed.' },
      { status: 503 },
    );
  }

  const requested = parsed.data.amount ? Number(parsed.data.amount) : FAUCET_MINT_CAP;
  if (!Number.isFinite(requested) || requested <= 0 || requested > FAUCET_MINT_CAP) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: `Amount must be between 1 and ${FAUCET_MINT_CAP} tUSDC.`,
      },
      { status: 400 },
    );
  }

  try {
    const raw = parseTokenAmount(String(requested), 7);
    const proof = await invokeContract({
      contractId: tokenId,
      fn: 'mint',
      args: [
        new Address(parsed.data.address).toScVal(),
        nativeToScVal(raw, { type: 'i128' }),
      ],
    });
    return Response.json({
      ...proof,
      amount: String(requested),
      amountRaw: raw.toString(),
      tokenId,
    }, { status: proof.ok ? 200 : 502 });
  } catch (error) {
    return errorJsonResponse(error);
  }
}

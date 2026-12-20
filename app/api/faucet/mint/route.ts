import { Address, nativeToScVal } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { parseTokenAmount } from '@/lib/pullcord/crypto';
import { FAUCET_MINT_CAP, getTestUsdcContractId } from '@/lib/server/config';
import { clientIpFromRequest, errorJsonResponse } from '@/lib/server/http';
import { verifyPowSubmission } from '@/lib/server/pow';
import {
  checkDailySponsoredTxBudget,
  checkRateLimit,
  rateLimitResponse,
} from '@/lib/server/rate-limit';
import { powSubmissionSchema } from '@/lib/server/schemas';
import { assertSponsorReady } from '@/lib/server/sponsor-guard';
import { invokeContract } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

const faucetSchema = z
  .object({
    address: z.string().regex(/^G[A-Z2-7]{55}$/, 'Enter a valid Stellar G... address'),
    amount: z.string().optional(),
    pow: powSubmissionSchema.optional(),
  })
  .strict();

export async function POST(req: Request) {
  const blocked = await assertSponsorReady();
  if (blocked) return blocked;

  const ip = clientIpFromRequest(req);
  const ipLimit = await checkRateLimit('faucet-mint-ip', ip, 3600, 6);
  if (!ipLimit.allowed) {
    return rateLimitResponse(
      'Hourly faucet limit reached for this network.',
      ipLimit.retryAfterSecs,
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

  const powCheck = verifyPowSubmission(parsed.data.pow);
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

  const addrLimit = await checkRateLimit('faucet-mint-addr', parsed.data.address, 3600, 3);
  if (!addrLimit.allowed) {
    return rateLimitResponse(
      'Hourly test tUSDC faucet limit reached for this wallet address.',
      addrLimit.retryAfterSecs,
    );
  }

  const daily = await checkDailySponsoredTxBudget();
  if (!daily.allowed) {
    return rateLimitResponse(
      'Daily sponsored transaction limit reached on Testnet.',
      daily.retryAfterSecs,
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
    return Response.json(
      {
        ...proof,
        amount: String(requested),
        amountRaw: raw.toString(),
        tokenId,
      },
      { status: proof.ok ? 200 : 502 },
    );
  } catch (error) {
    return errorJsonResponse(error);
  }
}

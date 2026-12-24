import { createHash, randomUUID } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { computeRescueFingerprint, formatTokenAmount, hexToBytes } from '@/lib/pullcord/crypto';
import { RECOVER_CONTEXT, isFreshProof, recoveryMessage } from '@/lib/recover';
import { getPullCordWasmHash, getTestUsdcContractId, isSponsorConfigured } from '@/lib/server/config';
import { clientIpFromRequest, errorJsonResponse } from '@/lib/server/http';
import { checkRateLimit, rateLimitResponse } from '@/lib/server/rate-limit';
import { signVaultRelayToken } from '@/lib/server/session-token';
import { ensureSponsorFunded, readContractWithAccount, server } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

const fail = (status: number, message: string) => Response.json({ ok: false, message }, { status });

/**
 * Re-issues a vault's relay token to whoever holds its rescue key.
 * The rescue private key stays in the browser; only a signature arrives here.
 */
export async function POST(req: Request) {
  const limit = await checkRateLimit('vault-recover-ip', clientIpFromRequest(req), 3600, 20);
  if (!limit.allowed) return rateLimitResponse('Too many recovery attempts.', limit.retryAfterSecs);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { vaultId, ownerAddress, publicKey, signature } = body ?? {};
  const issuedAt = Number(body?.issuedAt);
  if (
    typeof vaultId !== 'string' ||
    !/^C[A-Z2-7]{55}$/.test(vaultId) ||
    typeof ownerAddress !== 'string' ||
    !/^G[A-Z2-7]{55}$/.test(ownerAddress) ||
    typeof publicKey !== 'string' ||
    !/^[0-9a-f]{3904}$/i.test(publicKey) ||
    typeof signature !== 'string' ||
    !/^[0-9a-f]{6618}$/i.test(signature)
  ) {
    return fail(400, 'That recovery request is not valid.');
  }
  if (!isFreshProof(issuedAt, Date.now())) {
    return fail(400, 'The recovery proof expired. Check this device clock and try again.');
  }

  try {
    const valid = ml_dsa65.verify(
      hexToBytes(signature),
      recoveryMessage(vaultId, ownerAddress, issuedAt),
      hexToBytes(publicKey),
      { context: new TextEncoder().encode(RECOVER_CONTEXT) },
    );
    if (!valid) return fail(403, 'The rescue key signature did not verify.');

    const tokenId = getTestUsdcContractId();
    const wasmHash = getPullCordWasmHash();
    if (!isSponsorConfigured() || !tokenId || !wasmHash) return fail(503, 'Recovery is not available right now.');

    // Only real PullCord vaults: a look-alike contract must not get sponsored calls.
    const wasm = await server.getContractWasmByContractId(vaultId).catch(() => null);
    if (!wasm || createHash('sha256').update(wasm).digest('hex') !== wasmHash.toLowerCase()) {
      return fail(404, 'No PullCord vault was found at that address on Testnet.');
    }

    const account = await server.getAccount((await ensureSponsorFunded()).publicKey());
    const status = await readContractWithAccount<Record<string, unknown>>(account, vaultId, 'get_status');
    const onChain = Buffer.from(status.rescue_pubkey_hash as Uint8Array).toString('hex');
    const fingerprint = computeRescueFingerprint(publicKey.toLowerCase());
    if (onChain !== fingerprint.toLowerCase()) {
      return fail(403, 'This rescue key does not belong to that vault.');
    }

    return Response.json({
      ok: true,
      vault: {
        vaultId,
        tokenId,
        relayToken: signVaultRelayToken({ sessionId: randomUUID(), vaultId, tokenId, ownerAddress }),
        ownerAddress,
        rescueFingerprint: fingerprint,
        fastCap: formatTokenAmount(String(status.fast_cap), 7),
        dailyCap: formatTokenAmount(String(status.daily_cap), 7),
        delaySecs: Number(status.delay_secs),
        allowlist: [],
        deployTxHash: null,
        initTxHash: null,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    return errorJsonResponse(error);
  }
}

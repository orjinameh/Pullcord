import { randomBytes, randomUUID } from 'node:crypto';
import { Address, Keypair, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import {
  computeRescueFingerprint,
  formatTokenAmount,
  hexToBytes,
  parseTokenAmount,
} from '@/lib/pullcord/crypto';
import {
  EXPLORER_BASE_URL,
  NETWORK_PASSPHRASE,
  RPC_URL,
  explorerContractUrl,
  explorerTxUrl,
  getPullCordWasmHash,
  getTestUsdcContractId,
  isSponsorConfigured,
} from '@/lib/server/config';
import {
  clientIpFromRequest,
  errorJsonResponse,
  vaultCreateAddressLimiter,
  vaultCreateIpLimiter,
} from '@/lib/server/http';
import { createVaultRequestSchema } from '@/lib/server/schemas';
import { signVaultRelayToken } from '@/lib/server/session-token';
import { createContractFromWasmHash, invokeContract } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!isSponsorConfigured()) {
    return Response.json(
      {
        ok: false,
        errorCode: 'SponsorNotConfigured',
        message: 'Live Testnet vault creation is not available right now.',
      },
      { status: 503 },
    );
  }

  const ip = clientIpFromRequest(req);
  if (!vaultCreateIpLimiter.allow(ip)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Hourly vault creation limit reached for this network. Please try again later.',
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { ok: false, errorCode: 'ValidationError', message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const parsed = createVaultRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: parsed.error.issues[0]?.message ?? 'Please check your vault settings.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  if (!vaultCreateAddressLimiter.allow(input.ownerAddress)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'RateLimited',
        message: 'Hourly vault creation limit reached for this wallet. Please try again later.',
      },
      { status: 429 },
    );
  }

  const tokenId = getTestUsdcContractId();
  const wasmHash = getPullCordWasmHash();
  if (!tokenId || !wasmHash || !/^[0-9a-fA-F]{64}$/.test(wasmHash)) {
    return Response.json(
      {
        ok: false,
        errorCode: 'NotDeployed',
        message: 'Testnet vault contracts are not available right now.',
      },
      { status: 503 },
    );
  }

  let fastCapRaw: bigint;
  let dailyCapRaw: bigint;
  let hotRaw: Uint8Array;
  let rescueRaw: Uint8Array;
  const delaySecs = input.delaySecs ?? 60;
  const allowlist = Array.from(new Set(input.allowlist ?? []));

  try {
    fastCapRaw = parseTokenAmount(input.fastCap ?? '50', 7);
    dailyCapRaw = parseTokenAmount(input.dailyCap ?? '200', 7);
    if (fastCapRaw < BigInt(0)) {
      return Response.json(
        { ok: false, errorCode: 'ValidationError', message: 'Fast lane cap cannot be negative.' },
        { status: 400 },
      );
    }
    if (dailyCapRaw < fastCapRaw) {
      return Response.json(
        {
          ok: false,
          errorCode: 'ValidationError',
          message: 'Daily limit must be at least the fast lane cap.',
        },
        { status: 400 },
      );
    }
    if (delaySecs < 10) {
      return Response.json(
        {
          ok: false,
          errorCode: 'ValidationError',
          message: 'Hold time must be at least 10 seconds.',
        },
        { status: 400 },
      );
    }
    hotRaw = /^G[A-Z2-7]{55}$/.test(input.hotPublicKey)
      ? new Uint8Array(Keypair.fromPublicKey(input.hotPublicKey).rawPublicKey())
      : hexToBytes(input.hotPublicKey);
    if (hotRaw.length !== 32) {
      return Response.json(
        { ok: false, errorCode: 'ValidationError', message: 'Device public key must be 32 bytes.' },
        { status: 400 },
      );
    }
    rescueRaw = hexToBytes(input.rescuePublicKey);
    if (rescueRaw.length !== 1952) {
      return Response.json(
        { ok: false, errorCode: 'ValidationError', message: 'Rescue public key must be 1952 bytes.' },
        { status: 400 },
      );
    }
  } catch (err) {
    return Response.json(
      {
        ok: false,
        errorCode: 'ValidationError',
        message: err instanceof Error ? err.message : 'Invalid vault configuration.',
      },
      { status: 400 },
    );
  }

  try {
    // Deploy and initialize in the same server step so no uninitialized vault ID is ever exposed.
    const deployed = await createContractFromWasmHash({
      wasmHash,
      salt: randomBytes(32),
    });
    if (!deployed.ok) {
      return Response.json(
        {
          ok: false,
          errorCode: deployed.errorCode ?? 'DeployFailed',
          message: deployed.errorMessage ?? 'Could not deploy your vault on Testnet.',
        },
        { status: 502 },
      );
    }

    const vaultId = deployed.contractId;
    if (!StrKey.isValidContract(vaultId)) {
      return Response.json(
        { ok: false, errorCode: 'InternalError', message: 'Generated vault address was invalid.' },
        { status: 500 },
      );
    }

    const allowlistScVal = xdr.ScVal.scvVec(
      allowlist.map((addr) => new Address(addr).toScVal()),
    );
    const initialized = await invokeContract({
      contractId: vaultId,
      fn: 'init',
      args: [
        nativeToScVal(hotRaw, { type: 'bytes' }),
        nativeToScVal(rescueRaw, { type: 'bytes' }),
        nativeToScVal(fastCapRaw, { type: 'i128' }),
        nativeToScVal(dailyCapRaw, { type: 'i128' }),
        nativeToScVal(BigInt(delaySecs), { type: 'u64' }),
        allowlistScVal,
      ],
    });
    if (!initialized.ok) {
      return Response.json(
        {
          ok: false,
          errorCode: initialized.errorCode ?? 'InitFailed',
          message: initialized.errorMessage ?? 'Could not initialize your vault on Testnet.',
        },
        { status: 502 },
      );
    }

    const sessionId = randomUUID();
    const relayToken = signVaultRelayToken({
      sessionId,
      vaultId,
      tokenId,
      ownerAddress: input.ownerAddress,
    });
    const rescueFingerprint = computeRescueFingerprint(rescueRaw);

    return Response.json({
      ok: true,
      sessionId,
      vaultId,
      tokenId,
      relayToken,
      rescueFingerprint,
      network: 'testnet',
      networkPassphrase: NETWORK_PASSPHRASE,
      rpcUrl: RPC_URL,
      explorerBaseUrl: EXPLORER_BASE_URL,
      txHashes: {
        deploy: deployed.txHash ?? null,
        init: initialized.txHash ?? null,
      },
      explorerUrls: {
        vault: explorerContractUrl(vaultId),
        deploy: deployed.txHash ? explorerTxUrl(deployed.txHash) : null,
        init: initialized.txHash ? explorerTxUrl(initialized.txHash) : null,
      },
      config: {
        fastCap: formatTokenAmount(fastCapRaw, 7),
        dailyCap: formatTokenAmount(dailyCapRaw, 7),
        delaySecs,
        fastCapRaw: fastCapRaw.toString(),
        dailyCapRaw: dailyCapRaw.toString(),
        allowlist,
      },
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    return errorJsonResponse(error);
  }
}

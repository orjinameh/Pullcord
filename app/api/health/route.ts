import {
  RPC_URL,
  getPullCordWasmHash,
  getTestUsdcContractId,
  isSponsorConfigured,
} from '@/lib/server/config';
import { clientIpFromRequest, generalLimiter } from '@/lib/server/http';
import { server as rpcServer } from '@/lib/server/stellar';

export const runtime = 'nodejs';
export const maxDuration = 60;

let cachedProtocolVersion: { value: string; expiresAt: number } | undefined;

async function getProtocolVersion(): Promise<string> {
  if (cachedProtocolVersion && cachedProtocolVersion.expiresAt > Date.now()) {
    return cachedProtocolVersion.value;
  }
  try {
    const latest = await rpcServer.getLatestLedger();
    const value = String(latest.protocolVersion ?? 'unknown');
    cachedProtocolVersion = { value, expiresAt: Date.now() + 15_000 };
    return value;
  } catch {
    return cachedProtocolVersion?.value ?? '30';
  }
}

export async function GET(req: Request) {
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

  return Response.json({
    ok: true,
    sponsorConfigured: isSponsorConfigured(),
    network: 'testnet',
    protocolVersion: await getProtocolVersion(),
    rpcUrl: RPC_URL,
    contractIds: {
      testUsdc: getTestUsdcContractId() ?? '',
      pullCordWasmHash: getPullCordWasmHash() ?? '',
    },
  });
}

import {
  HORIZON_URL,
  SPONSOR_MIN_BALANCE_XLM,
  getSponsorKeypair,
  isSponsorConfigured,
} from './config';

export interface SponsorBalanceStatus {
  configured: boolean;
  sponsorLow: boolean;
  balanceXlm: number | null;
  minBalanceXlm: number;
}

const CACHE_TTL_MS = 30_000;
let cached: { status: SponsorBalanceStatus; expiresAt: number } | null = null;

export async function checkSponsorBalance(): Promise<SponsorBalanceStatus> {
  if (!isSponsorConfigured()) {
    return {
      configured: false,
      sponsorLow: false,
      balanceXlm: null,
      minBalanceXlm: SPONSOR_MIN_BALANCE_XLM,
    };
  }

  const now = Date.now();
  if (cached && now < cached.expiresAt) {
    return cached.status;
  }

  try {
    const publicKey = getSponsorKeypair().publicKey();
    const horizon = HORIZON_URL.replace(/\/$/, '');
    const res = await fetch(`${horizon}/accounts/${encodeURIComponent(publicKey)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Horizon returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      balances?: Array<{ asset_type?: string; balance?: string }>;
    };
    const native = data.balances?.find((b) => b.asset_type === 'native');
    const balanceXlm = native ? Number(native.balance) : 0;
    if (!Number.isFinite(balanceXlm)) {
      throw new Error('Invalid native balance from Horizon');
    }
    const status: SponsorBalanceStatus = {
      configured: true,
      sponsorLow: balanceXlm < SPONSOR_MIN_BALANCE_XLM,
      balanceXlm,
      minBalanceXlm: SPONSOR_MIN_BALANCE_XLM,
    };
    cached = { status, expiresAt: now + CACHE_TTL_MS };
    return status;
  } catch (err) {
    // Fail open only on temporary balance-read errors, never when balance is known to be low.
    console.warn('[pullcord] Sponsor balance check failed (failing open):', err instanceof Error ? err.message : err);
    if (cached?.status.sponsorLow) {
      return cached.status;
    }
    return {
      configured: true,
      sponsorLow: false,
      balanceXlm: cached?.status.balanceXlm ?? null,
      minBalanceXlm: SPONSOR_MIN_BALANCE_XLM,
    };
  }
}

export async function assertSponsorReady(): Promise<Response | null> {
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
  const balance = await checkSponsorBalance();
  if (balance.sponsorLow) {
    return Response.json(
      {
        ok: false,
        errorCode: 'SponsorLow',
        message: 'The demo sponsor is temporarily low on test XLM. Showing the verified replay instead.',
      },
      { status: 503 },
    );
  }
  return null;
}

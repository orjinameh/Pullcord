'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  checkTestnetAccountExists,
  fundAccountWithFriendbot,
  type FriendbotFundingResult,
} from '@/lib/protect-client';
import { shortenAddress } from '@/lib/wallet';

interface FriendbotFundingCardProps {
  address: string;
  onFunded: (result?: Extract<FriendbotFundingResult, { ok: true }>) => void;
  onSkip?: () => void;
  skipLabel?: string;
  compact?: boolean;
}

export function FriendbotFundingCard({
  address,
  onFunded,
  onSkip,
  skipLabel = 'Skip for now',
  compact = false,
}: FriendbotFundingCardProps) {
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<FriendbotFundingResult | null>(null);

  const handleFund = async () => {
    setBusy(true);
    setResult(null);
    try {
      const res = await fundAccountWithFriendbot(address);
      setResult(res);
      if (res.ok) {
        onFunded(res);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecheck = async () => {
    setChecking(true);
    setResult(null);
    try {
      const status = await checkTestnetAccountExists(address);
      if (status === 'funded') {
        const res: Extract<FriendbotFundingResult, { ok: true }> = {
          ok: true,
          alreadyFunded: true,
          txHash: null,
          explorerUrl: null,
          message: 'Your Testnet account is now active with test XLM.',
        };
        setResult(res);
        onFunded(res);
      } else if (status === 'unfunded') {
        setResult({
          ok: false,
          message: 'This account still does not exist on Stellar Testnet yet. Try Friendbot below.',
        });
      } else {
        setResult({
          ok: false,
          message: 'Could not verify the account on Testnet right now. Please try again.',
        });
      }
    } finally {
      setChecking(false);
    }
  };

  const succeeded = result?.ok === true;

  return (
    <div
      role={succeeded ? 'status' : 'alert'}
      className={`rounded-2xl border-2 border-[#0E1B33] ${
        succeeded ? 'bg-[#E8FAF7]' : 'bg-[#FFF4DC]'
      } ${compact ? 'p-4' : 'p-5'} shadow-[0_4px_0_#0E1B33]`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] shadow-[0_2px_0_#0E1B33] ${
            succeeded ? 'bg-[#10B5A0] text-white' : 'bg-[#FFCC66] text-[#0E1B33]'
          }`}
        >
          {succeeded ? (
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Coins className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-extrabold text-[#0E1B33]">
            {succeeded ? 'Wallet funded with test XLM' : 'Your wallet needs test XLM first'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#0E1B33]/75">
            {succeeded ? (
              result.message
            ) : (
              <>
                Account <span className="font-mono font-bold text-[#0E1B33]">{shortenAddress(address, 6, 4)}</span>{' '}
                is not active on Stellar Testnet yet. Fund it with free test XLM before creating or depositing to a vault.
              </>
            )}
          </p>

          {result && !result.ok && (
            <div className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-[#C93829]/30 bg-[#FFF0EE] px-3 py-2 text-xs text-[#C93829]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <span>{result.message}</span>
                {result.explorerUrl && (
                  <a
                    href={result.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-2 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
                  >
                    View tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          )}

          {succeeded && result.explorerUrl && (
            <a
              href={result.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
            >
              View Friendbot tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}

          {!succeeded && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || checking}
                onClick={() => void handleFund()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[36px] sm:py-1.5"
              >
                {busy ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Funding with Friendbot…
                  </>
                ) : (
                  <>
                    <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                    Fund with Friendbot
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busy || checking}
                onClick={() => void handleRecheck()}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border-2 border-[#0E1B33] bg-white px-3 py-2 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#EEF3F8] disabled:opacity-50 sm:min-h-[36px] sm:py-1.5"
              >
                {checking ? <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                Check again
              </button>

              {onSkip && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onSkip}
                  className="ml-auto min-h-[44px] text-xs font-bold text-[#0E1B33]/65 underline underline-offset-2 hover:text-[#0E1B33] sm:min-h-0"
                >
                  {skipLabel}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

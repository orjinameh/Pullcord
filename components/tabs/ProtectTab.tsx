'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Coins,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { IsoBlock, IsoStage, Lock3D, Shield3D } from '@/components/three-d';
import { formatTokenAmount, explorerTxUrl } from '@/lib/pullcord/crypto';
import type { VaultState } from '@/lib/pullcord/types';
import { shortenAddress, type ConnectedWallet } from '@/lib/wallet';

interface ProtectTabProps {
  isActive: boolean;
  mode: 'live' | 'replay';
  wallet: ConnectedWallet | null;
  onOpenConnect: () => void;
  onWatchDemo: () => void;
}

interface FaucetResult {
  ok: boolean;
  txHash?: string;
  explorerUrl?: string;
  amount?: string;
  errorCode?: string;
  message?: string;
  errorMessage?: string;
}

export function ProtectTab({
  isActive,
  mode,
  wallet,
  onOpenConnect,
  onWatchDemo,
}: ProtectTabProps) {
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [faucetResult, setFaucetResult] = useState<FaucetResult | null>(null);

  const [lookupInput, setLookupInput] = useState('');
  const [watchedVaultId, setWatchedVaultId] = useState<string | null>(null);
  const [vaultState, setVaultState] = useState<VaultState | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultLoading, setVaultLoading] = useState(false);

  const fetchVault = useCallback(async (contractId: string) => {
    setVaultLoading(true);
    setVaultError(null);
    try {
      const qs = wallet ? `?addresses=${encodeURIComponent(`${contractId},${wallet.address}`)}` : `?addresses=${encodeURIComponent(contractId)}`;
      const res = await fetch(`/api/vault/${encodeURIComponent(contractId)}/state${qs}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || data?.errorCode || 'Could not load vault state');
      }
      setVaultState(data as VaultState);
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : String(err));
    } finally {
      setVaultLoading(false);
    }
  }, [wallet]);

  useEffect(() => {
    if (!watchedVaultId || !isActive) return;
    const id = window.setInterval(() => {
      void fetchVault(watchedVaultId);
    }, 5000);
    return () => window.clearInterval(id);
  }, [watchedVaultId, isActive, fetchVault]);

  const handleOpenVault = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = lookupInput.trim();
    if (!/^C[A-Z2-7]{55}$/.test(clean)) {
      setVaultError('Enter a valid Stellar contract ID starting with C (56 characters).');
      return;
    }
    setWatchedVaultId(clean);
    void fetchVault(clean);
  };

  const handleGetTestUsdc = async () => {
    if (!wallet) return;
    setFaucetBusy(true);
    setFaucetResult(null);
    try {
      const res = await fetch('/api/faucet/mint', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: wallet.address }),
      });
      const data = (await res.json()) as FaucetResult;
      setFaucetResult(data);
    } catch (err) {
      setFaucetResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Faucet request failed.',
      });
    } finally {
      setFaucetBusy(false);
    }
  };

  const vaultBalanceRaw = watchedVaultId && vaultState ? vaultState.balances[watchedVaultId] ?? '0' : '0';
  const walletBalanceRaw = wallet && vaultState ? vaultState.balances[wallet.address] ?? '0' : null;

  return (
    <div className="mx-auto my-auto grid w-full max-w-6xl grid-cols-1 items-center gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:gap-8">
      <div className="space-y-4 lg:col-span-7">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0E1B33] sm:text-4xl">
            Protect your funds
          </h1>
          <p className="mt-1.5 text-sm text-[#0E1B33]/72">
            Connect a Stellar Testnet wallet, grab test tUSDC, or inspect an existing PullCord vault live on-chain.
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#0E1B33] bg-[#FFF4DC] px-4 py-2.5 text-[11px] font-medium text-[#0E1B33] shadow-[0_3px_0_#0E1B33]">
          <div>
            <strong>Testnet only.</strong> Test tokens, no real value. PullCord protects funds you move into the vault. It does not protect your existing wallet. If you lose the rescue key, the vault can&apos;t be rescued.
          </div>
          {mode === 'replay' && (
            <div className="border-t border-[#0E1B33]/15 pt-1.5 text-[#C93829]">
              <strong>Sponsor not configured:</strong> Read-only replay of a confirmed Testnet run. Faucet minting and sponsored relay actions are disabled until <span className="font-mono">SPONSOR_SECRET</span> is set.
            </div>
          )}
        </div>

        {!wallet ? (
          <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-5 shadow-[0_5px_0_#0E1B33]">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] text-white shadow-[0_2px_0_#0E1B33]">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0E1B33]">
                  Connect a wallet to create your vault
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#0E1B33]/70">
                  Freighter (desktop) and Albedo (mobile &amp; desktop) are supported on Stellar Testnet.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenConnect}
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-4 py-2 text-xs font-bold text-white shadow-[0_3px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54]"
                  >
                    Connect wallet
                  </button>
                  <button
                    type="button"
                    onClick={onWatchDemo}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF5A47] underline underline-offset-2 hover:text-[#C93829]"
                  >
                    No wallet? Try the demo
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#0E1B33] bg-[#E8FAF7] px-4 py-3 shadow-[0_3px_0_#0E1B33]">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#0A7C6E]">
                  Step 1 · Connected ({wallet.kind})
                </span>
                <div className="font-mono text-xs font-bold text-[#0E1B33]">
                  {shortenAddress(wallet.address, 8, 6)}
                </div>
              </div>
              <button
                type="button"
                disabled={mode !== 'live' || faucetBusy}
                onClick={handleGetTestUsdc}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-white px-3 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFCC66] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                {faucetBusy ? 'Minting…' : 'Get test tUSDC'}
              </button>
            </div>

            {faucetResult && (
              <div
                role="status"
                className={`rounded-xl border-2 border-[#0E1B33] px-3.5 py-2 text-xs ${
                  faucetResult.ok ? 'bg-[#E8FAF7]' : 'bg-[#FFF0EE]'
                }`}
              >
                {faucetResult.ok ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A7C6E]">
                      Minted {faucetResult.amount} tUSDC to your Testnet wallet.
                    </span>
                    {faucetResult.txHash && (
                      <a
                        href={
                          faucetResult.explorerUrl ||
                          explorerTxUrl('https://stellar.expert/explorer/testnet', faucetResult.txHash)
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
                      >
                        View tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : (
                  <span className="text-[#C93829]">
                    {faucetResult.message || faucetResult.errorMessage || 'Faucet request failed.'}
                  </span>
                )}
              </div>
            )}

            <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#FFCC66] text-[#0E1B33] shadow-[0_2px_0_#0E1B33]">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0E1B33]">
                    Real vault creation is coming next. Try the demo.
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#0E1B33]/72">
                    Per the contract and SDK audited in this repo (<span className="font-mono">contracts/pullcord_vault/src/lib.rs</span> &amp; <span className="font-mono">packages/client/</span>), creating a wallet-controlled vault cannot honestly ship without changing the contract:
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-snug text-[#0E1B33]/75">
                    <li>
                      <span className="font-mono">spend_fast</span> and <span className="font-mono">queue_transfer</span> verify raw Ed25519 signatures over PullCord&apos;s <span className="font-mono">PULLCORD_V1:</span> digest, which Freighter/Albedo cannot produce via <span className="font-mono">signTransaction</span> or SEP-43 <span className="font-mono">signMessage</span>.
                    </li>
                    <li>
                      <span className="font-mono">PullCordVault::init</span> has no on-chain <span className="font-mono">safe_haven</span> field (it is supplied at rescue time).
                    </li>
                    <li>
                      <span className="font-mono">packages/client</span> has no <span className="font-mono">createVault</span>, <span className="font-mono">deposit</span>, or browser wallet-signer adapter.
                    </li>
                  </ul>
                  <button
                    type="button"
                    onClick={onWatchDemo}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-4 py-2 text-xs font-bold text-white shadow-[0_3px_0_#0E1B33] hover:-translate-y-0.5"
                  >
                    Try the demo
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33]">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0E1B33]">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Open existing vault (read-only live monitor)
          </div>
          <form onSubmit={handleOpenVault} className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Paste PullCordVault contract ID (C...)"
              aria-label="PullCordVault contract ID"
              className="flex-1 rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-1.5 font-mono text-xs text-[#0E1B33] placeholder:text-[#0E1B33]/40 focus:outline-none focus:ring-2 focus:ring-[#3B4B7A]"
            />
            <button
              type="submit"
              disabled={vaultLoading}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] px-3.5 py-1.5 text-xs font-bold text-white shadow-[0_2px_0_#0E1B33] hover:bg-[#2E3C66] disabled:opacity-50"
            >
              {vaultLoading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              Load state
            </button>
          </form>

          {vaultError && (
            <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#C93829]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {vaultError}
            </div>
          )}

          {vaultState && watchedVaultId && (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#0E1B33]/10 pt-3 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-[#EEF3F8] p-2">
                <span className="block text-[10px] text-[#0E1B33]/60">Vault balance</span>
                <span className="font-mono font-bold text-[#0E1B33]">
                  ${Number(formatTokenAmount(vaultBalanceRaw, 7)).toLocaleString('en-US')}
                </span>
              </div>
              <div className="rounded-lg bg-[#EEF3F8] p-2">
                <span className="block text-[10px] text-[#0E1B33]/60">Hot key</span>
                <span className={`font-bold ${vaultState.status.frozen ? 'text-[#C93829]' : 'text-[#0A7C6E]'}`}>
                  {vaultState.status.frozen ? 'Frozen' : 'Active'}
                </span>
              </div>
              <div className="rounded-lg bg-[#EEF3F8] p-2">
                <span className="block text-[10px] text-[#0E1B33]/60">Pending tx</span>
                <span className="font-mono font-bold text-[#0E1B33]">
                  {vaultState.pending.filter((p) => !p.cancelled && !p.settled).length}
                </span>
              </div>
              <div className="rounded-lg bg-[#EEF3F8] p-2">
                <span className="block text-[10px] text-[#0E1B33]/60">
                  {walletBalanceRaw !== null ? 'Your tUSDC' : 'Hold time'}
                </span>
                <span className="font-mono font-bold text-[#0E1B33]">
                  {walletBalanceRaw !== null
                    ? `$${Number(formatTokenAmount(walletBalanceRaw, 7)).toLocaleString('en-US')}`
                    : `${vaultState.status.delaySecs}s`}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="hidden items-center justify-center lg:col-span-5 lg:flex">
        <IsoStage
          isActive={isActive}
          maxTilt={5}
          label="Reactive isometric PullCord vault shield showing connection and vault lock status."
          className="h-[300px] w-full"
        >
          <div className="relative flex flex-col items-center">
            <IsoBlock
              width={186}
              height={166}
              depth={30}
              hue={vaultState?.status.frozen ? 'teal' : wallet ? 'vault' : 'slate'}
              radius={22}
            >
              <div className="flex flex-col items-center gap-2">
                {wallet ? (
                  <Shield3D size={56} hue="teal" checked />
                ) : (
                  <Lock3D size={52} hue="amber" locked={false} />
                )}
                <span className="font-display text-sm font-extrabold text-white">
                  {vaultState?.status.frozen
                    ? 'Vault frozen'
                    : wallet
                      ? 'Wallet connected'
                      : 'Awaiting wallet'}
                </span>
              </div>
            </IsoBlock>
          </div>
        </IsoStage>
      </div>
    </div>
  );
}

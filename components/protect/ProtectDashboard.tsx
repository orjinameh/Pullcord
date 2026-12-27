'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { DraggablePullCord } from '@/components/illustrations';
import type { PullCordClient } from '@/lib/pullcord';
import { explorerContractUrl, explorerTxUrl, formatTokenAmount, parseTokenAmount } from '@/lib/pullcord/crypto';
import type { HotKeypair, RescueKeypair, VaultState } from '@/lib/pullcord/types';
import {
  buildDeviceKeyFile,
  downloadJsonFile,
  loadDeviceKey,
  parseDeviceKeyFile,
  parseRescueKeyFile,
  saveDeviceKey,
  type SavedVaultMeta,
} from '@/lib/device-keys';
import { DEFAULT_EXPLORER_URL, pullVaultCord, isAllowlisted,
  replaceDeviceKey,
  sendFromVault, settleTransfer } from '@/lib/protect-client';
import type { UnfreezeResult } from '@/lib/protect-client';
import { AllowlistCard } from '@/components/protect/AllowlistCard';
import { AlertsCard } from '@/components/protect/AlertsCard';
import { UnfreezeCard } from '@/components/protect/UnfreezeCard';
import type { StoredReceipt } from '@/lib/receipts';
import { shortenAddress } from '@/lib/wallet';

export interface DashboardTxEntry {
  id: string;
  label: string;
  txHash: string;
  explorerUrl: string;
  detail?: string;
}

interface ProtectDashboardProps {
  isActive: boolean;
  client: PullCordClient;
  vault: SavedVaultMeta;
  walletAddress: string;
  initialTxEntries: DashboardTxEntry[];
  onGoDeposit: () => void;
  onLiveStateChange: (state: VaultState | null) => void;
  onReceipt?: (receipt: StoredReceipt) => void;
}

function formatCountdown(secondsLeft: number): string {
  if (secondsLeft <= 0) return 'Ready to settle';
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m ${secs}s`;
  }
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function ProtectDashboard({
  isActive,
  client,
  vault,
  walletAddress,
  initialTxEntries,
  onGoDeposit,
  onLiveStateChange,
  onReceipt,
}: ProtectDashboardProps) {
  const [liveState, setLiveState] = useState<VaultState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [nowSec, setNowSec] = useState<number>(0);

  const [deviceKey, setDeviceKey] = useState<HotKeypair | null>(null);
  const [deviceKeyChecked, setDeviceKeyChecked] = useState(false);
  const [deviceKeyError, setDeviceKeyError] = useState<string | null>(null);

  const [sendTo, setSendTo] = useState('');
  const [sendAmount, setSendAmount] = useState('10');
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [rescueFileName, setRescueFileName] = useState<string | null>(null);
  const [rescueKeyInMemory, setRescueKeyInMemory] = useState<RescueKeypair | null>(null);
  const [rescueError, setRescueError] = useState<string | null>(null);
  const [safeRecipient, setSafeRecipient] = useState(walletAddress);
  const [selectedCancelId, setSelectedCancelId] = useState<string>('auto');
  const [cordBusy, setCordBusy] = useState(false);
  const [cordPulledResult, setCordPulledResult] = useState<{
    sweptAmount: string;
    safeRecipient: string;
    txHash?: string;
    explorerUrl?: string;
  } | null>(null);

  const [txHistory, setTxHistory] = useState<DashboardTxEntry[]>(initialTxEntries);
  const [vaultCopied, setVaultCopied] = useState(false);
  const deviceFileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [deviceKeyOpen, setDeviceKeyOpen] = useState(false);
  const [replaceBusy, setReplaceBusy] = useState(false);
  const [replaceDone, setReplaceDone] = useState(false);
  const rescueFileInputRef = useRef<HTMLInputElement>(null);

  const appendTx = useCallback((entry: DashboardTxEntry) => {
    setTxHistory((prev) => [entry, ...prev.filter((item) => item.txHash !== entry.txHash)].slice(0, 12));
  }, []);

  const fetchLive = useCallback(async () => {
    setRefreshing(true);
    try {
      const state = await client.getLiveState(vault.vaultId, [vault.vaultId, walletAddress]);
      setLiveState(state);
      setLoadError(null);
      onLiveStateChange(state);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not refresh vault state.');
    } finally {
      setRefreshing(false);
    }
  }, [client, vault.vaultId, walletAddress, onLiveStateChange]);

  useEffect(() => {
    let active = true;
    loadDeviceKey(vault.vaultId).then((loaded) => {
      if (!active) return;
      setDeviceKey(loaded);
      setDeviceKeyChecked(true);
      if (!loaded) setDeviceKeyOpen(true);
    });
    return () => {
      active = false;
    };
  }, [vault.vaultId]);

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    client
      .getLiveState(vault.vaultId, [vault.vaultId, walletAddress])
      .then((state) => {
        if (!active) return;
        setLiveState(state);
        setLoadError(null);
        onLiveStateChange(state);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Could not load vault state.');
      });
    const pollId = window.setInterval(() => {
      void fetchLive();
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(pollId);
    };
  }, [isActive, client, vault.vaultId, walletAddress, fetchLive, onLiveStateChange]);

  useEffect(() => {
    if (!isActive) return;
    const rafId = window.requestAnimationFrame(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    });
    const id = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(id);
    };
  }, [isActive]);

  const activePending = useMemo(
    () => (liveState?.pending ?? []).filter((p) => !p.cancelled && !p.settled),
    [liveState],
  );

  const vaultBalanceRaw = BigInt(liveState?.balances[vault.vaultId] ?? '0');
  const fastCapRaw = BigInt(liveState?.status.fastCap ?? parseTokenAmount(vault.fastCap, 7));
  const dailyCapRaw = BigInt(liveState?.status.dailyCap ?? parseTokenAmount(vault.dailyCap, 7));
  const ledgerNow = liveState?.ledgerTimestamp ?? nowSec;
  const nowBucket = Math.floor(ledgerNow / 86_400);
  const dailySpentRaw =
    liveState && liveState.status.dailyBucket === nowBucket
      ? BigInt(liveState.status.dailySpent)
      : BigInt(0);
  const dailyPct =
    dailyCapRaw > BigInt(0)
      ? Math.min(100, Number((dailySpentRaw * BigInt(100)) / dailyCapRaw))
      : 0;

  const isFrozen = Boolean(liveState?.status.frozen);

  const [allowlistedTo, setAllowlistedTo] = useState<string | null>(null);
  const [allowlistVersion, setAllowlistVersion] = useState(0);

  useEffect(() => {
    const destination = sendTo.trim();
    if (!/^[GC][A-Z2-7]{55}$/.test(destination)) return;
    let stale = false;
    void isAllowlisted(vault.vaultId, destination).then((allowed) => {
      if (!stale) setAllowlistedTo(allowed ? destination : null);
    });
    return () => {
      stale = true;
    };
  }, [sendTo, vault.vaultId, allowlistVersion]);

  const sendPreviewLane = useMemo(() => {
    try {
      const amt = parseTokenAmount(sendAmount || '0', 7);
      if (amt <= BigInt(0)) return null;
      const trusted = allowlistedTo === sendTo.trim();
      return (amt <= fastCapRaw || trusted) && dailySpentRaw + amt <= dailyCapRaw ? 'fast' : 'hold';
    } catch {
      return null;
    }
  }, [sendAmount, sendTo, allowlistedTo, fastCapRaw, dailySpentRaw, dailyCapRaw]);

  const handleExportDeviceKey = () => {
    if (!deviceKey) return;
    const data = buildDeviceKeyFile(vault.vaultId, deviceKey);
    downloadJsonFile(`pullcord-device-key-${vault.vaultId.slice(0, 8)}.json`, data);
  };

  const handleImportDeviceKey = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDeviceKeyError(null);
    try {
      const text = await file.text();
      const imported = parseDeviceKeyFile(text, vault.vaultId);
      await saveDeviceKey(vault.vaultId, imported);
      setDeviceKey(imported);
    } catch (err) {
      setDeviceKeyError(err instanceof Error ? err.message : 'Could not import device key.');
    } finally {
      e.target.value = '';
    }
  };

  const handleReplaceDeviceKey = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReplaceBusy(true);
    setReplaceDone(false);
    setDeviceKeyError(null);
    try {
      const rescueKeypair = parseRescueKeyFile(await file.text(), vault.vaultId);
      const result = await replaceDeviceKey({ client, vault, rescueKeypair });
      setDeviceKey(result.hotKeypair);
      setReplaceDone(true);
      if (result.txHash) {
        const url = result.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, result.txHash);
        appendTx({ id: result.txHash, label: 'Device key replaced', txHash: result.txHash, explorerUrl: url });
        onReceipt?.({
          id: `protect:${result.txHash}`,
          source: 'protect',
          vaultId: vault.vaultId,
          title: 'Device key replaced',
          subtitle: 'Rotated by the rescue key',
          status: 'confirmed',
          txHash: result.txHash,
          ledger: result.ledger ?? null,
          explorerUrl: url,
          timestamp: new Date().toISOString(),
        });
      }
      void fetchLive();
    } catch (err) {
      setDeviceKeyError(err instanceof Error ? err.message : 'Could not replace the device key.');
    } finally {
      setReplaceBusy(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceKey) {
      setSendError('Load your device key on this browser to send from the vault.');
      return;
    }
    const destination = sendTo.trim();
    if (!/^[GC][A-Z2-7]{55}$/.test(destination)) {
      setSendError('Enter a valid Stellar recipient address (G... or C...).');
      return;
    }
    setSendBusy(true);
    setSendError(null);
    try {
      const result = await sendFromVault({
        client,
        vault,
        hotKeypair: deviceKey,
        to: destination,
        amount: sendAmount.trim(),
      });
      if (result.txHash) {
        const url = result.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, result.txHash);
        const detail =
          result.lane === 'hold' && result.pendingId !== undefined
            ? `Holding lane #${result.pendingId}`
            : 'Instant lane';
        appendTx({
          id: result.txHash,
          label:
            result.lane === 'fast'
              ? `Fast spend · ${result.amountFormatted} tUSDC`
              : `Queued · ${result.amountFormatted} tUSDC`,
          txHash: result.txHash,
          explorerUrl: url,
          detail,
        });
        onReceipt?.({
          id: `protect:${result.txHash}`,
          source: 'protect',
          vaultId: vault.vaultId,
          title: result.lane === 'fast' ? 'Fast-lane send' : 'Queued transfer',
          subtitle: `${detail} to ${shortenAddress(destination)}`,
          amountFormatted: result.amountFormatted,
          status: 'confirmed',
          txHash: result.txHash,
          ledger: result.ledger ?? null,
          explorerUrl: url,
          timestamp: new Date().toISOString(),
        });
      }
      setSendTo('');
      await fetchLive();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Transfer could not be submitted.');
    } finally {
      setSendBusy(false);
    }
  };

  const [settlingId, setSettlingId] = useState<number | null>(null);
  const [settleError, setSettleError] = useState<string | null>(null);

  const handleSettle = async (id: number) => {
    setSettlingId(id);
    setSettleError(null);
    try {
      const proof = await settleTransfer(vault, id);
      if (proof.txHash) {
        const url = proof.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, proof.txHash);
        appendTx({ id: proof.txHash, label: `Completed queued transfer #${id}`, txHash: proof.txHash, explorerUrl: url });
        onReceipt?.({
          id: `protect:${proof.txHash}`,
          source: 'protect',
          vaultId: vault.vaultId,
          title: `Completed queued transfer #${id}`,
          status: 'confirmed',
          txHash: proof.txHash,
          ledger: proof.ledger ?? null,
          explorerUrl: url,
          timestamp: new Date().toISOString(),
        });
      }
      await fetchLive();
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : 'Could not complete the transfer.');
    } finally {
      setSettlingId(null);
    }
  };

  const handleLoadRescueFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRescueError(null);
    try {
      const text = await file.text();
      const parsed = parseRescueKeyFile(text, vault.vaultId);
      setRescueKeyInMemory(parsed);
      setRescueFileName(file.name);
    } catch (err) {
      setRescueKeyInMemory(null);
      setRescueFileName(null);
      setRescueError(err instanceof Error ? err.message : 'Invalid rescue key file.');
    } finally {
      e.target.value = '';
    }
  };

  const executePullCord = async () => {
    if (isFrozen || cordBusy) return;
    if (!rescueKeyInMemory) {
      setRescueError('Load your saved rescue key file first.');
      return;
    }
    const destination = safeRecipient.trim();
    if (!/^[GC][A-Z2-7]{55}$/.test(destination)) {
      setRescueError('Enter a valid Safe Haven address (G... or C...).');
      return;
    }
    const cancelId =
      selectedCancelId === 'none'
        ? null
        : selectedCancelId === 'auto'
          ? activePending[activePending.length - 1]?.id ?? null
          : Number(selectedCancelId);

    setCordBusy(true);
    setRescueError(null);
    try {
      const res = await pullVaultCord({
        client,
        vault,
        rescueKeypair: rescueKeyInMemory,
        safeRecipient: destination,
        cancelId: cancelId !== null && Number.isFinite(cancelId) ? cancelId : null,
      });
      // Drop the rescue private key from memory as soon as rescue completes.
      setRescueKeyInMemory(null);
      setRescueFileName(null);
      setCordPulledResult({
        sweptAmount: formatTokenAmount(res.sweptAmountRaw, 7),
        safeRecipient: destination,
        txHash: res.txHash,
        explorerUrl:
          res.explorerUrl || (res.txHash ? explorerTxUrl(DEFAULT_EXPLORER_URL, res.txHash) : undefined),
      });
      if (res.txHash) {
        const url = res.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, res.txHash);
        const sweptFormatted = formatTokenAmount(res.sweptAmountRaw, 7);
        appendTx({
          id: res.txHash,
          label: `Emergency cord · Swept ${sweptFormatted} tUSDC`,
          txHash: res.txHash,
          explorerUrl: url,
          detail: `To ${shortenAddress(destination)}`,
        });
        onReceipt?.({
          id: `protect:${res.txHash}`,
          source: 'protect',
          vaultId: vault.vaultId,
          title: 'Emergency cord pulled',
          subtitle: `Froze key & swept to ${shortenAddress(destination)}`,
          amountFormatted: sweptFormatted,
          status: 'confirmed',
          txHash: res.txHash,
          ledger: res.ledger ?? null,
          explorerUrl: url,
          timestamp: new Date().toISOString(),
        });
      }
      await fetchLive();
    } catch (err) {
      setRescueError(err instanceof Error ? err.message : 'Emergency rescue failed.');
    } finally {
      setCordBusy(false);
    }
  };

  const canPullCord = Boolean(rescueKeyInMemory) && !isFrozen && !cordBusy;

  const handleCancelledForUnfreeze = (entry: { id: number; txHash?: string; ledger?: number | null; explorerUrl?: string }) => {
    if (!entry.txHash) return;
    const url = entry.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, entry.txHash);
    appendTx({ id: entry.txHash, label: `Cancelled queued transfer #${entry.id}`, txHash: entry.txHash, explorerUrl: url });
    onReceipt?.({
      id: `protect:${entry.txHash}`,
      source: 'protect',
      vaultId: vault.vaultId,
      title: `Cancelled queued transfer #${entry.id}`,
      status: 'confirmed',
      txHash: entry.txHash,
      ledger: entry.ledger ?? null,
      explorerUrl: url,
      timestamp: new Date().toISOString(),
    });
  };

  const handleUnfrozen = (result: UnfreezeResult) => {
    setDeviceKey(result.hotKeypair);
    setDeviceKeyError(null);
    setCordPulledResult(null);
    setRescueKeyInMemory(null);
    setRescueFileName(null);
    setRescueError(null);
    setSelectedCancelId('auto');
    if (result.txHash) {
      const url = result.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, result.txHash);
      appendTx({
        id: result.txHash,
        label: 'Vault unfrozen with a new device key',
        txHash: result.txHash,
        explorerUrl: url,
      });
      onReceipt?.({
        id: `protect:${result.txHash}`,
        source: 'protect',
        vaultId: vault.vaultId,
        title: 'Vault unfrozen',
        subtitle: 'Device key rotated by the rescue key',
        status: 'confirmed',
        txHash: result.txHash,
        ledger: result.ledger ?? null,
        explorerUrl: url,
        timestamp: new Date().toISOString(),
      });
    }
    void fetchLive();
  };

  const handleAllowlistChanged = (change: {
    target: string;
    allowed: boolean;
    txHash?: string;
    ledger?: number | null;
    explorerUrl?: string;
  }) => {
    setAllowlistVersion((v) => v + 1);
    if (!change.txHash) return;
    const url = change.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, change.txHash);
    const title = change.allowed ? 'Trusted address added' : 'Trusted address removed';
    appendTx({ id: change.txHash, label: title, txHash: change.txHash, explorerUrl: url, detail: shortenAddress(change.target) });
    onReceipt?.({
      id: `protect:${change.txHash}`,
      source: 'protect',
      vaultId: vault.vaultId,
      title,
      subtitle: `${shortenAddress(change.target)}, signed by the rescue key`,
      status: 'confirmed',
      txHash: change.txHash,
      ledger: change.ledger ?? null,
      explorerUrl: url,
      timestamp: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      {isFrozen && liveState && (
        <UnfreezeCard
          client={client}
          vault={vault}
          walletAddress={walletAddress}
          liveState={liveState}
          onCancelled={handleCancelledForUnfreeze}
          onUnfrozen={handleUnfrozen}
        />
      )}

      <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0E1B33]/10 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border border-[#0E1B33] px-2 py-0.5 text-[10px] font-bold ${
                  isFrozen ? 'bg-[#FFF0EE] text-[#C93829]' : 'bg-[#E8FAF7] text-[#0A7C6E]'
                }`}
              >
                {isFrozen ? (
                  <>
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    Frozen
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Active
                  </>
                )}
              </span>
              <a
                href={explorerContractUrl(DEFAULT_EXPLORER_URL, vault.vaultId)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#3B4B7A] hover:underline"
              >
                {shortenAddress(vault.vaultId, 6, 4)}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <button
                type="button"
                aria-label="Copy vault contract ID"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(vault.vaultId);
                    setVaultCopied(true);
                    window.setTimeout(() => setVaultCopied(false), 1600);
                  } catch {
                    setVaultCopied(false);
                  }
                }}
                className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-[#0E1B33]/25 bg-[#EEF3F8] text-[#0E1B33] hover:bg-white"
              >
                {vaultCopied ? <Check className="h-3 w-3 text-[#0A7C6E]" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
              </button>
            </div>
            <div className="mt-0.5 text-[11px] text-[#0E1B33]/60">
              Fast lane: {vault.fastCap} tUSDC · Daily cap: {vault.dailyCap} tUSDC · Hold: {vault.delaySecs}s
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoDeposit}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border-2 border-[#0E1B33] bg-[#E8FAF7] px-3 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-white sm:min-h-[34px] sm:px-2.5 sm:py-1"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Deposit
            </button>
            <button
              type="button"
              onClick={() => void fetchLive()}
              disabled={refreshing}
              aria-label="Refresh vault state"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] p-1.5 text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-white disabled:opacity-50 sm:min-h-[34px] sm:min-w-[34px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-[#C93829]/30 bg-[#FFF0EE] px-3 py-2 text-xs text-[#C93829]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {loadError}
          </div>
        )}

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#0E1B33]/15 bg-[#EEF3F8] p-3">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#0E1B33]/60">
              Vault balance
            </span>
            <span className="mt-1 block font-mono text-xl font-extrabold text-[#0E1B33]">
              {formatTokenAmount(vaultBalanceRaw, 7)} <span className="text-xs font-bold">tUSDC</span>
            </span>
          </div>

          <div className="rounded-xl border border-[#0E1B33]/15 bg-[#EEF3F8] p-3">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#0E1B33]/60">
              Today&apos;s spend
            </span>
            <span className="mt-1 block font-mono text-sm font-extrabold text-[#0E1B33]">
              {formatTokenAmount(dailySpentRaw, 7)} / {formatTokenAmount(dailyCapRaw, 7)} tUSDC
            </span>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#0E1B33]/10">
              <div
                className="h-full rounded-full bg-[#10B5A0] transition-all"
                style={{ width: `${dailyPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#0E1B33]/15 bg-[#EEF3F8] p-3">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#0E1B33]/60">
              Pending transfers
            </span>
            <span className="mt-1 block font-mono text-xl font-extrabold text-[#0E1B33]">
              {activePending.length}
            </span>
            <span className="text-[11px] text-[#0E1B33]/60">
              {activePending.length > 0 ? 'Waiting in holding lane' : 'Holding lane clear'}
            </span>
          </div>
        </div>

        {activePending.length > 0 && (
          <div className="mt-3 space-y-2 border-t border-[#0E1B33]/10 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#0E1B33]">
              <Clock className="h-3.5 w-3.5 text-[#FF5A47]" aria-hidden="true" />
              Transfers in holding lane
            </div>
            {settleError && <p className="text-[11px] font-semibold text-[#C93829]">{settleError}</p>}
            {activePending.map((item) => {
              const driftAdjustedNow = Math.max(nowSec, ledgerNow);
              const secsLeft = item.executeAfter - driftAdjustedNow;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FFF4DC] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-[#0E1B33]">
                      #{item.id} · {formatTokenAmount(item.amount, 7)} tUSDC
                    </span>
                    <span className="ml-2 font-mono text-[11px] text-[#0E1B33]/70">
                      to {shortenAddress(item.to)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#C93829]">
                      {formatCountdown(secsLeft)}
                    </span>
                    {secsLeft <= 0 && !isFrozen && (
                      <button
                        type="button"
                        disabled={settlingId !== null}
                        onClick={() => void handleSettle(item.id)}
                        className="inline-flex min-h-[44px] items-center rounded-xl border-2 border-[#0E1B33] bg-white px-3 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] disabled:opacity-50 sm:min-h-[32px]"
                      >
                        {settlingId === item.id ? 'Sending…' : 'Send now'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Send + Pull Cord Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <form
          onSubmit={handleSend}
          className="flex flex-col justify-between rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-[#3B4B7A]" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-[#0E1B33]">Send tUSDC</h3>
            </div>
            <div>
              <label htmlFor="protect-send-to" className="block text-[11px] font-bold text-[#0E1B33]/80">
                Recipient address
              </label>
              <input
                id="protect-send-to"
                type="text"
                value={sendTo}
                onChange={(e) => setSendTo(e.target.value)}
                placeholder="G... or C..."
                disabled={isFrozen || sendBusy}
                className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] placeholder:text-[#0E1B33]/40 focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] disabled:opacity-50 sm:min-h-[38px] sm:py-1.5 sm:text-sm"
              />
            </div>
            <div>
              <label htmlFor="protect-send-amt" className="block text-[11px] font-bold text-[#0E1B33]/80">
                Amount (tUSDC)
              </label>
              <input
                id="protect-send-amt"
                type="text"
                inputMode="decimal"
                value={sendAmount}
                onChange={(e) => setSendAmount(e.target.value)}
                disabled={isFrozen || sendBusy}
                className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] disabled:opacity-50 sm:min-h-[38px] sm:py-1.5 sm:text-sm"
              />
              {sendPreviewLane && !isFrozen && (
                <p className="mt-1 text-[11px] font-semibold text-[#0E1B33]/70">
                  Route:{' '}
                  <span className={sendPreviewLane === 'fast' ? 'text-[#0A7C6E]' : 'text-[#C93829]'}>
                    {sendPreviewLane === 'fast'
                      ? 'Instant lane (sends immediately)'
                      : `Holding lane (waits ${vault.delaySecs}s so you can cancel)`}
                  </span>
                </p>
              )}
            </div>
            {sendError && (
              <p className="text-[11px] font-semibold text-[#C93829] [overflow-wrap:anywhere]">{sendError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isFrozen || !deviceKey || sendBusy}
            className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-4 py-2 text-xs font-bold text-white shadow-[0_3px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sendBusy ? 'Signing & sending…' : isFrozen ? 'Vault frozen' : 'Sign with device key & send'}
          </button>
        </form>

        {/* Pull the cord */}
        <div className="rounded-2xl border-2 border-[#0E1B33] bg-[#FFF4DC] p-4 shadow-[0_5px_0_#0E1B33]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#C93829]" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-[#0E1B33]">Pull the cord</h3>
              </div>
              <p className="text-[11px] leading-snug text-[#0E1B33]/75">
                Upload your rescue key file to freeze the device key, cancel a pending transfer, and sweep funds to safety.
              </p>

              {cordPulledResult ? (
                <div className="space-y-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#E8FAF7] p-3 text-xs">
                  <div className="font-bold text-[#0A7C6E]">
                    Cord pulled · Swept {cordPulledResult.sweptAmount} tUSDC
                  </div>
                  <div className="font-mono text-[11px] text-[#0E1B33]/75">
                    Safe Haven: {shortenAddress(cordPulledResult.safeRecipient)}
                  </div>
                  {cordPulledResult.explorerUrl && (
                    <a
                      href={cordPulledResult.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
                    >
                      View rescue tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="protect-safe-haven" className="block text-[11px] font-bold text-[#0E1B33]/80">
                      Safe Haven address
                    </label>
                    <input
                      id="protect-safe-haven"
                      type="text"
                      value={safeRecipient}
                      onChange={(e) => setSafeRecipient(e.target.value)}
                      placeholder="G... or C..."
                      disabled={isFrozen || cordBusy}
                      className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-2 font-mono text-base text-[#0E1B33] focus:outline-none focus:ring-2 focus:ring-[#FF5A47] disabled:opacity-50 sm:min-h-[38px] sm:py-1.5 sm:text-xs"
                    />
                  </div>

                  {activePending.length > 0 && (
                    <div>
                      <label htmlFor="protect-cancel-id" className="block text-[11px] font-bold text-[#0E1B33]/80">
                        Cancel holding-lane transfer
                      </label>
                      <select
                        id="protect-cancel-id"
                        value={selectedCancelId}
                        onChange={(e) => setSelectedCancelId(e.target.value)}
                        disabled={isFrozen || cordBusy}
                        className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-2 font-mono text-base text-[#0E1B33] sm:min-h-[38px] sm:py-1.5 sm:text-xs"
                      >
                        <option value="auto">Latest pending (#{activePending[activePending.length - 1].id})</option>
                        {activePending.map((item) => (
                          <option key={item.id} value={String(item.id)}>
                            #{item.id} · {formatTokenAmount(item.amount, 7)} tUSDC
                          </option>
                        ))}
                        <option value="none">Do not cancel any pending</option>
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={isFrozen || cordBusy}
                      onClick={() => rescueFileInputRef.current?.click()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-white px-3 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#EEF3F8] disabled:opacity-50 sm:min-h-[34px] sm:w-auto sm:text-[11px]"
                    >
                      <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {rescueFileName ? `Loaded: ${rescueFileName.slice(0, 18)}…` : 'Load rescue key file (.json)'}
                      </span>
                    </button>
                    <input
                      ref={rescueFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleLoadRescueFile}
                      className="hidden"
                    />
                  </div>

                  {rescueError && (
                    <p className="text-[11px] font-semibold text-[#C93829] [overflow-wrap:anywhere]">{rescueError}</p>
                  )}

                  <button
                    type="button"
                    disabled={!canPullCord}
                    onClick={() => void executePullCord()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-3 py-2 text-xs font-bold text-white shadow-[0_3px_0_#0E1B33] hover:bg-[#E84836] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {cordBusy ? 'Rescuing vault…' : isFrozen ? 'Vault already frozen' : 'Pull the cord'}
                  </button>

                  {/* Mobile draggable cord */}
                  <div className="flex justify-center pt-2 sm:hidden">
                    <DraggablePullCord
                      height={146}
                      draggable={canPullCord}
                      pulled={isFrozen}
                      pending={cordBusy}
                      disabled={!canPullCord}
                      threshold={44}
                      onPull={() => void executePullCord()}
                      label="Drag down to pull emergency cord"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="hidden shrink-0 flex-col items-center pt-1 sm:flex">
              <DraggablePullCord
                height={172}
                draggable={canPullCord}
                pulled={isFrozen}
                pending={cordBusy}
                disabled={!canPullCord}
                threshold={44}
                onPull={() => void executePullCord()}
                label="Drag down to pull emergency cord"
              />
            </div>
          </div>
        </div>
      </div>

      {vault.relayToken && !isFrozen && (
        <AllowlistCard client={client} vault={vault} onChanged={handleAllowlistChanged} />
      )}

      {vault.relayToken && <AlertsCard relayToken={vault.relayToken} />}

      {/* Device key: folded away unless it needs attention */}
      <details
        open={deviceKeyOpen}
        onToggle={(e) => setDeviceKeyOpen(e.currentTarget.open)}
        className="rounded-2xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-4 text-xs shadow-[0_3px_0_#0E1B33]"
      >
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 font-bold text-[#0E1B33] [&::-webkit-details-marker]:hidden">
          <KeyRound className="h-4 w-4 shrink-0 text-[#3B4B7A]" aria-hidden="true" />
          Device key
          <span className={deviceKey ? 'text-[#0A7C6E]' : 'text-[#C93829]'}>
            {!deviceKeyChecked ? '(checking…)' : deviceKey ? '(saved on this browser)' : '(missing on this browser)'}
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[11px] text-[#3B4B7A]">
            {deviceKeyOpen ? 'Hide' : 'Show'}
            <ChevronDown
              className={`h-4 w-4 transition-transform ${deviceKeyOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </summary>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <p className="text-[11px] text-[#0E1B33]/70">
            This key lives in this browser. If it may be stolen, pull the cord.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {deviceKey ? (
              <button
                type="button"
                onClick={handleExportDeviceKey}
                className="inline-flex items-center gap-1 rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFCC66] sm:min-h-[32px]"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                Export device key
              </button>
            ) : (
              <button
                type="button"
                onClick={() => deviceFileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFCC66] sm:min-h-[32px]"
              >
                <Upload className="h-3 w-3" aria-hidden="true" />
                Import device key
              </button>
            )}
            {!isFrozen && vault.relayToken && (
              <button
                type="button"
                disabled={replaceBusy || !liveState || activePending.length > 0}
                onClick={() => replaceFileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFCC66] disabled:opacity-50 sm:min-h-[32px]"
              >
                <RefreshCw className={`h-3 w-3 ${replaceBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                {replaceBusy ? 'Replacing…' : 'Replace device key'}
              </button>
            )}
            <input
              ref={replaceFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleReplaceDeviceKey}
              className="hidden"
            />
            <input
              ref={deviceFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportDeviceKey}
              className="hidden"
            />
          </div>
        </div>
        {!isFrozen && vault.relayToken && (
          <p className="pb-3 text-[11px] text-[#0E1B33]/70">
            {activePending.length > 0
              ? 'Replace is off while transfers are waiting. If you did not queue them, pull the cord.'
              : 'New browser? Replace device key asks for your rescue key file and gives this browser a new key. The old one stops working.'}
          </p>
        )}
        {replaceDone && (
          <p role="status" className="pb-3 text-[11px] font-semibold text-[#0A7C6E]">
            Device key replaced.
          </p>
        )}
        {deviceKeyError && (
          <p role="alert" className="pb-3 text-[11px] font-semibold text-[#C93829] [overflow-wrap:anywhere]">
            {deviceKeyError}
          </p>
        )}
      </details>

      {/* Recent transactions */}
      {txHistory.length > 0 && (
        <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0E1B33]/65">
            Confirmed Testnet transactions
          </h3>
          <ul className="mt-2 divide-y divide-[#0E1B33]/10 text-xs">
            {txHistory.map((tx) => (
              <li key={tx.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-bold text-[#0E1B33]">{tx.label}</span>
                  {tx.detail && (
                    <span className="ml-2 text-[11px] text-[#0E1B33]/60">{tx.detail}</span>
                  )}
                </div>
                <a
                  href={tx.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] hover:underline"
                >
                  {tx.txHash.slice(0, 8)}…{tx.txHash.slice(-6)}
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

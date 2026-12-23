'use client';

import React, { useRef, useState } from 'react';
import { KeyRound, Upload } from 'lucide-react';
import { parseRescueKeyFile, type SavedVaultMeta } from '@/lib/device-keys';
import { formatTokenAmount } from '@/lib/pullcord/crypto';
import type { PullCordClient } from '@/lib/pullcord';
import type { RescueKeypair, VaultState } from '@/lib/pullcord/types';
import { unfreezeVault, type UnfreezeResult } from '@/lib/protect-client';
import { planUnfreeze } from '@/lib/unfreeze-plan';

interface UnfreezeCardProps {
  client: PullCordClient;
  vault: SavedVaultMeta;
  walletAddress: string;
  liveState: VaultState;
  onCancelled: (entry: UnfreezeResult['cancelled'][number]) => void;
  onUnfrozen: (result: UnfreezeResult) => void;
}

export function UnfreezeCard({
  client,
  vault,
  walletAddress,
  liveState,
  onCancelled,
  onUnfrozen,
}: UnfreezeCardProps) {
  const [rescueKey, setRescueKey] = useState<RescueKeypair | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [recipient, setRecipient] = useState(walletAddress);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const plan = planUnfreeze(liveState.status.nextPendingId, liveState.pending);
  const openCount = plan.ok ? plan.cancelIds.length : 0;
  const balanceRaw = BigInt(liveState.balances[vault.vaultId] ?? '0');
  const sweepsLeftover = openCount > 0 && balanceRaw > BigInt(0);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      setRescueKey(parseRescueKeyFile(await file.text(), vault.vaultId));
      setFileName(file.name);
    } catch (err) {
      setRescueKey(null);
      setFileName(null);
      setError(err instanceof Error ? err.message : 'Invalid rescue key file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUnfreeze = async () => {
    if (!rescueKey || busy) return;
    const destination = recipient.trim();
    if (openCount > 0 && (!/^[GC][A-Z2-7]{55}$/.test(destination) || destination === vault.vaultId)) {
      setError('Enter a valid Safe Haven address that is not the vault itself.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await unfreezeVault({
        client,
        vault,
        rescueKeypair: rescueKey,
        leftoverRecipient: destination,
        onStatus: setStatus,
        onCancelled,
      });
      // Drop the rescue private key from memory as soon as it has been used.
      setRescueKey(null);
      setFileName(null);
      onUnfrozen(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unfreeze the vault.');
    } finally {
      setStatus(null);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border-2 border-[#0E1B33] bg-[#E8FAF7] p-4 shadow-[0_5px_0_#0E1B33]">
      <div className="flex items-center gap-1.5">
        <KeyRound className="h-4 w-4 shrink-0 text-[#0A7C6E]" aria-hidden="true" />
        <h3 className="font-display text-base font-bold text-[#0E1B33]">Vault frozen. Unfreeze it safely</h3>
      </div>
      <p className="text-[11px] leading-snug text-[#0E1B33]/75">
        Your rescue key can replace the device key and reopen the vault. The old device key stops working for good.
        {openCount > 0 &&
          ` First, ${openCount} queued transfer${openCount === 1 ? ' is' : 's are'} cancelled so nothing can leave after unfreezing.`}
      </p>

      {!plan.ok && <p className="text-[11px] font-semibold text-[#C93829]">{plan.reason}</p>}

      {sweepsLeftover && (
        <div>
          <label htmlFor="unfreeze-recipient" className="block text-[11px] font-bold text-[#0E1B33]/80">
            Cancelling also moves the {formatTokenAmount(balanceRaw, 7)} tUSDC still in the vault to
          </label>
          <input
            id="unfreeze-recipient"
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            disabled={busy}
            className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-2 font-mono text-base text-[#0E1B33] disabled:opacity-50 sm:min-h-[38px] sm:py-1.5 sm:text-xs"
          />
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-white px-3 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] disabled:opacity-50"
      >
        <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{fileName ? `Loaded: ${fileName}` : 'Load rescue key file (.json)'}</span>
      </button>
      <input ref={inputRef} type="file" accept=".json,application/json" onChange={handleFile} className="hidden" />

      {error && <p className="text-[11px] font-semibold text-[#C93829] [overflow-wrap:anywhere]">{error}</p>}
      {status && (
        <p role="status" className="text-[11px] font-semibold text-[#0E1B33]/75">
          {status}
        </p>
      )}

      <button
        type="button"
        disabled={!rescueKey || busy || !plan.ok}
        onClick={() => void handleUnfreeze()}
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#0A7C6E] px-3 py-2 text-xs font-bold text-white shadow-[0_3px_0_#0E1B33] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? 'Working…' : 'Unfreeze with a new device key'}
      </button>
    </div>
  );
}

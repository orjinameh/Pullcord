'use client';

import React, { useRef, useState } from 'react';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { KeyRound } from 'lucide-react';
import { bytesToHex, hexToBytes } from '@/lib/pullcord/crypto';
import { parseRescueKeyFile, type SavedVaultMeta } from '@/lib/device-keys';
import { RECOVER_CONTEXT, recoveryMessage } from '@/lib/recover';

export function RecoverVaultCard({
  ownerAddress,
  onRecovered,
}: {
  ownerAddress: string;
  onRecovered: (vault: SavedVaultMeta) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recover = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const rescue = parseRescueKeyFile(text);
      const vaultId = (JSON.parse(text) as { vaultId?: unknown }).vaultId;
      if (typeof vaultId !== 'string') throw new Error('This rescue key file does not name a vault.');

      // Signed here; the private key is never sent.
      const issuedAt = Date.now();
      const signature = bytesToHex(
        ml_dsa65.sign(recoveryMessage(vaultId, ownerAddress, issuedAt), hexToBytes(rescue.secretKey), {
          context: new TextEncoder().encode(RECOVER_CONTEXT),
        }),
      );
      const res = await fetch('/api/vault/recover', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ vaultId, ownerAddress, publicKey: rescue.publicKey, signature, issuedAt }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; vault?: SavedVaultMeta };
      if (!res.ok || !data.ok || !data.vault) throw new Error(data.message || 'Could not recover the vault.');
      onRecovered(data.vault);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not recover the vault.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]">
      <div className="flex items-center gap-1.5">
        <KeyRound className="h-4 w-4 shrink-0 text-[#C93829]" aria-hidden="true" />
        <h3 className="font-display text-base font-bold text-[#0E1B33]">Lost your device?</h3>
      </div>
      <p className="text-[11px] leading-snug text-[#0E1B33]/75">
        Load your rescue key file to open that vault here and pull the cord. The key stays on this device.
      </p>
      {error && <p className="text-[11px] font-semibold text-[#C93829]">{error}</p>}
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void recover(file);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-white px-3 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] disabled:opacity-50"
      >
        {busy ? 'Checking on Testnet…' : 'Recover with rescue key file'}
      </button>
    </div>
  );
}

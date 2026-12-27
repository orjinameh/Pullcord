'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Upload, UserCheck } from 'lucide-react';
import { parseRescueKeyFile, type SavedVaultMeta } from '@/lib/device-keys';
import type { PullCordClient } from '@/lib/pullcord';
import type { RescueKeypair } from '@/lib/pullcord/types';
import { readAllowlisted, updateAllowlist, type AllowlistResult } from '@/lib/protect-client';

interface AllowlistCardProps {
  client: PullCordClient;
  vault: SavedVaultMeta;
  onChanged: (change: AllowlistResult & { target: string; allowed: boolean }) => void;
}

export function AllowlistCard({ client, vault, onChanged }: AllowlistCardProps) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  const [rescueKey, setRescueKey] = useState<RescueKeypair | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [lookup, setLookup] = useState<{ key: string; allowed: boolean | null } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const target = address.trim();
  const valid = /^[GC][A-Z2-7]{55}$/.test(target) && target !== vault.vaultId;
  const lookupKey = `${target}:${version}`;
  // undefined while reading, null if the chain could not be read.
  const allowed = valid && lookup?.key === lookupKey ? lookup.allowed : undefined;

  useEffect(() => {
    if (!valid) return;
    let stale = false;
    void readAllowlisted(vault.vaultId, target).then((value) => {
      if (!stale) setLookup({ key: lookupKey, allowed: value });
    });
    return () => {
      stale = true;
    };
  }, [valid, target, lookupKey, vault.vaultId]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      setRescueKey(parseRescueKeyFile(await file.text(), vault.vaultId));
      setFileName(file.name);
    } catch (err) {
      setRescueKey(null);
      setFileName(null);
      setError(err instanceof Error ? err.message : 'Invalid rescue key file.');
    }
  };

  const handleChange = async () => {
    if (!rescueKey || !valid || busy || typeof allowed !== 'boolean') return;
    const next = !allowed;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const result = await updateAllowlist({ client, vault, rescueKeypair: rescueKey, target, allowed: next });
      // Drop the rescue private key from memory as soon as it has been used.
      setRescueKey(null);
      setFileName(null);
      setVersion((v) => v + 1);
      setDone(next ? 'Address added to your trusted list.' : 'Address removed from your trusted list.');
      onChanged({ ...result, target, allowed: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the trusted list.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 shrink-0 text-[#3B4B7A]" aria-hidden="true" />
          <span className="font-display text-base font-bold text-[#0E1B33]">Trusted addresses</span>
        </span>
        <span className="flex items-center gap-1 text-[11px] font-bold text-[#3B4B7A]">
          {open ? 'Hide' : 'Show'}
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="mt-2 space-y-3">
          <p className="text-[11px] leading-snug text-[#0E1B33]/75">
            A trusted address can be paid instantly, even above the fast-lane limit. The daily cap still applies.
            Changing the list needs your rescue key. Enter an address to check it.
          </p>

          <div>
            <label htmlFor="protect-trusted-address" className="block text-[11px] font-bold text-[#0E1B33]/80">
              Address
            </label>
            <input
              id="protect-trusted-address"
              type="text"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setDone(null);
                setError(null);
              }}
              placeholder="G... or C..."
              disabled={busy}
              className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] placeholder:text-[#0E1B33]/40 disabled:opacity-50 sm:min-h-[38px] sm:py-1.5 sm:text-sm"
            />
            {valid && (
              <p role="status" className="mt-1 text-[11px] font-semibold text-[#0E1B33]/75">
                {allowed === undefined
                  ? 'Checking on Testnet…'
                  : allowed === null
                    ? 'Could not read the list from Testnet. Edit the address to try again.'
                    : allowed
                      ? 'This address is trusted.'
                      : 'This address is not on your trusted list.'}
              </p>
            )}
          </div>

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
          {done && <p className="text-[11px] font-semibold text-[#0A7C6E]">{done}</p>}

          <button
            type="button"
            disabled={!rescueKey || busy || typeof allowed !== 'boolean'}
            onClick={() => void handleChange()}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3 py-2 text-xs font-bold text-white shadow-[0_3px_0_rgba(14,27,51,0.35)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Signing & sending…' : allowed ? 'Remove from trusted list' : 'Add to trusted list'}
          </button>
        </div>
      )}
    </div>
  );
}

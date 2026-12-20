'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import {
  Check,
  Copy,
  ExternalLink,
  Printer,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { MLDSA_CONTEXT } from '@/lib/pullcord/crypto';
import { shortHash } from '@/lib/proof-model';
import type { StoredReceipt } from '@/lib/receipts';
import { RescueCardPrint } from '@/components/RescueCardPrint';

interface ProofsDrawerProps {
  open: boolean;
  onClose: () => void;
  referenceReceipt: StoredReceipt;
  browserReceipts: StoredReceipt[];
  restoredFromStorage: boolean;
  storageAvailable: boolean;
  onClearReceipts: () => void;
  onRunDemo: () => void;
  rescueFingerprint: string;
  vaultContractId: string;
  isDemoKey: boolean;
}

function formatReceiptTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ReceiptCard({ receipt }: { receipt: StoredReceipt }) {
  return (
    <div className="rounded-xl border-2 border-[#0E1B33] bg-white p-3.5 shadow-[0_3px_0_#0E1B33]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#0E1B33]">{receipt.title}</div>
          {receipt.subtitle && (
            <div className="text-[11px] text-[#0E1B33]/65">{receipt.subtitle}</div>
          )}
        </div>
        {receipt.amountFormatted && (
          <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#0E1B33]">
            {receipt.amountFormatted} tUSDC
          </span>
        )}
      </div>

      {receipt.status === 'confirmed' ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#0E1B33]/10 pt-2">
          <span className="text-[10px] font-bold uppercase tracking-wide text-[#0A7C6E]">
            CONFIRMED{receipt.ledger ? ` · #${receipt.ledger}` : ''}
            {receipt.timestamp ? (
              <span className="ml-1.5 font-normal normal-case text-[#0E1B33]/50">
                {formatReceiptTime(receipt.timestamp)}
              </span>
            ) : null}
          </span>
          {receipt.explorerUrl && (
            <a
              href={receipt.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#3B4B7A] underline hover:text-[#0E1B33]"
            >
              {receipt.txHash ? shortHash(receipt.txHash, 6, 4) : 'Explorer'}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      ) : (
        <div className="mt-2 border-t border-[#0E1B33]/10 pt-2">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-[#C93829]">
            REJECTED ON-CHAIN (SIMULATION)
          </span>
          <span className="font-mono text-[10px] text-[#0E1B33]/75">
            {receipt.errorCode ?? 'SimulationFailed'}
          </span>
        </div>
      )}
    </div>
  );
}

export function ProofsDrawer({
  open,
  onClose,
  referenceReceipt,
  browserReceipts,
  restoredFromStorage,
  storageAvailable,
  onClearReceipts,
  onRunDemo,
  rescueFingerprint,
  vaultContractId,
  isDemoKey,
}: ProofsDrawerProps) {
  const prefersReducedMotion = useReducedMotionSafe();
  const drawerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const demoReceipts = useMemo(
    () => browserReceipts.filter((r) => r.source === 'demo'),
    [browserReceipts],
  );

  const protectGroups = useMemo(() => {
    const groups = new Map<string, StoredReceipt[]>();
    for (const r of browserReceipts) {
      if (r.source !== 'protect') continue;
      const list = groups.get(r.vaultId) ?? [];
      list.push(r);
      groups.set(r.vaultId, list);
    }
    return Array.from(groups.entries());
  }, [browserReceipts]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rescueFingerprint);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') window.print();
  };

  return (
    <>
      <RescueCardPrint
        vaultContractId={vaultContractId}
        rescueFingerprint={rescueFingerprint}
        isDemoKey={isDemoKey}
      />

      <AnimatePresence>
        {open && (
          <div className="print-hide fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
              onClick={onClose}
              aria-hidden="true"
              className="absolute inset-0 bg-[#0E1B33]/40 backdrop-blur-xs"
            />

            <motion.div
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="proofs-drawer-title"
              initial={prefersReducedMotion ? { opacity: 1 } : { y: 40, opacity: 0.96 }}
              animate={{ y: 0, x: 0, opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { y: 40, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border-2 border-b-0 border-[#0E1B33] bg-[#EEF3F8] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-y-0 sm:border-r-0 sm:border-l-2 sm:pb-0"
            >
              <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-12 shrink-0 rounded-full bg-[#0E1B33]/20 sm:hidden" />
              <div className="flex items-start justify-between gap-3 border-b-2 border-[#0E1B33]/12 px-4 py-3.5 sm:px-5 sm:py-4">
                <div className="min-w-0">
                  <h2
                    id="proofs-drawer-title"
                    className="font-display text-xl font-extrabold tracking-tight text-[#0E1B33]"
                  >
                    Proofs &amp; Rescue Card
                  </h2>
                  <p className="mt-1 text-[11px] leading-snug text-[#0E1B33]/68">
                    Receipts appear here as you run the demo or use your vault. Each one links to the real transaction on Stellar Testnet.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close proofs drawer"
                  onClick={onClose}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-white text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#DCE5F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:h-9 sm:w-9"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-5">
                {/* Rescue Card */}
                <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-display text-lg font-extrabold text-[#0E1B33]">
                        PullCord Rescue Card
                      </div>
                      <div className="font-mono text-[10px] font-semibold text-[#0A7C6E]">
                        ML-DSA-65 · FIPS 204 · CAP-0087
                      </div>
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] text-white shadow-[0_2px_0_#0E1B33]">
                      <Shield className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>

                  <div className="mt-3 rounded-xl border border-[#0E1B33]/15 bg-[#EEF3F8] p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#0E1B33]/55">
                      SHA-256 Rescue Fingerprint
                    </div>
                    <div className="mt-1 break-words font-mono text-[11px] font-semibold text-[#0E1B33] [overflow-wrap:anywhere]">
                      {rescueFingerprint}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg bg-[#EEF3F8]/70 px-2.5 py-1.5">
                      <span className="block text-[9px] uppercase text-[#0E1B33]/55">Key / Sig Size</span>
                      <span className="font-mono font-semibold text-[#0E1B33]">1,952 B / 3,309 B</span>
                    </div>
                    <div className="rounded-lg bg-[#EEF3F8]/70 px-2.5 py-1.5">
                      <span className="block text-[9px] uppercase text-[#0E1B33]/55">Context</span>
                      <span className="font-mono font-semibold text-[#0E1B33]">{MLDSA_CONTEXT}</span>
                    </div>
                    <div className="col-span-2 rounded-lg bg-[#EEF3F8]/70 px-2.5 py-1.5">
                      <span className="block text-[9px] uppercase text-[#0E1B33]/55">Vault Contract</span>
                      <span className="block font-mono text-[10px] font-semibold text-[#0E1B33] [overflow-wrap:anywhere]">
                        {vaultContractId}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-[10px] leading-snug text-[#0E1B33]/65">
                    {isDemoKey
                      ? 'Demo keys are throwaway Testnet keys with no real value. Never fund or reuse them on mainnet.'
                      : 'Keep this card offline. The rescue key file is separate and is what actually pulls the cord.'}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[38px]"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#0A7C6E]" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy fingerprint
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrint}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[38px]"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      Print
                    </button>
                  </div>
                </div>

                {/* Section 1: This browser */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-[#0E1B33]/65">
                        This browser ({browserReceipts.length})
                      </div>
                      {restoredFromStorage && browserReceipts.length > 0 && (
                        <div className="text-[10px] font-medium text-[#0A7C6E]">
                          Restored from this browser
                        </div>
                      )}
                      {!storageAvailable && (
                        <div className="text-[10px] font-medium text-[#C93829]">
                          Receipts won&apos;t be saved after refresh
                        </div>
                      )}
                    </div>
                    {browserReceipts.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearReceipts}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#0E1B33]/30 bg-white px-2 py-1 text-[10px] font-bold text-[#0E1B33]/75 hover:border-[#C93829] hover:text-[#C93829]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Clear
                      </button>
                    )}
                  </div>

                  {browserReceipts.length === 0 ? (
                    <div className="rounded-xl border-2 border-dashed border-[#0E1B33]/25 bg-white/70 p-4 text-center">
                      <p className="text-xs text-[#0E1B33]/70">
                        Nothing yet. Run the demo to create real transactions.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRunDemo();
                        }}
                        className="mt-3 inline-flex items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-3.5 py-1.5 text-xs font-bold text-white shadow-[0_2px_0_#0E1B33] hover:bg-[#E84836]"
                      >
                        Run the demo
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {protectGroups.map(([vaultId, items]) => (
                        <div key={vaultId} className="space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-[#3B4B7A]">
                            <span>Protect vault · {shortHash(vaultId, 6, 4)}</span>
                            <span className="font-mono text-[10px] text-[#0E1B33]/50">
                              {items.length}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {items.map((receipt) => (
                              <ReceiptCard key={receipt.id} receipt={receipt} />
                            ))}
                          </div>
                        </div>
                      ))}

                      {demoReceipts.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-[#0E1B33]/70">
                            <span>Demo run</span>
                            <span className="font-mono text-[10px] text-[#0E1B33]/50">
                              {demoReceipts.length}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {demoReceipts.map((receipt) => (
                              <ReceiptCard key={receipt.id} receipt={receipt} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Section 2: Reference run */}
                <div className="space-y-2 border-t border-[#0E1B33]/12 pt-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#0E1B33]/65">
                    Reference run
                  </div>
                  <p className="text-[10px] text-[#0E1B33]/60">
                    Verified reference run (not from your session)
                  </p>
                  <ReceiptCard receipt={referenceReceipt} />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

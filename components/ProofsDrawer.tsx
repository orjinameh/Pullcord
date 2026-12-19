'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import { Check, Copy, ExternalLink, Printer, Shield, X } from 'lucide-react';
import { MLDSA_CONTEXT } from '@/lib/pullcord/crypto';
import { shortHash, type ProofRecord } from '@/lib/proof-model';

interface ProofsDrawerProps {
  open: boolean;
  onClose: () => void;
  proofs: ProofRecord[];
  rescueFingerprint: string;
  vaultContractId: string;
  mode: 'live' | 'replay';
}

export function ProofsDrawer({
  open,
  onClose,
  proofs,
  rescueFingerprint,
  vaultContractId,
  mode,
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
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="print-hide absolute inset-0 bg-[#0E1B33]/40 backdrop-blur-xs"
          />

          <motion.div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="proofs-drawer-title"
            initial={prefersReducedMotion ? { x: 0 } : { x: '100%' }}
            animate={{ x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l-2 border-[#0E1B33] bg-[#EEF3F8] shadow-2xl"
          >
            <div className="print-hide flex items-center justify-between border-b-2 border-[#0E1B33]/12 px-5 py-4">
              <div>
                <h2
                  id="proofs-drawer-title"
                  className="font-display text-xl font-extrabold tracking-tight text-[#0E1B33]"
                >
                  Proofs &amp; Rescue Card
                </h2>
                <p className="text-[11px] text-[#0E1B33]/65">
                  {mode === 'replay'
                    ? 'Confirmed Testnet run from deployments/testnet.json'
                    : 'Live session proofs captured on Stellar Testnet'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close proofs drawer"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-white text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#DCE5F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <div
                id="printable-rescue-card"
                className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]"
              >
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
                  <div className="mt-1 break-all font-mono text-[11px] font-semibold text-[#0E1B33]">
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
                    <span className="font-mono font-semibold text-[#0E1B33]">
                      {shortHash(vaultContractId, 10, 8)}
                    </span>
                  </div>
                </div>

                <p className="mt-3 text-[10px] leading-snug text-[#0E1B33]/60">
                  Demo keys are throwaway Testnet keys with no real value. Never fund or reuse them on mainnet.
                </p>

                <div className="print-hide mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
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
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Print
                  </button>
                </div>
              </div>

              <div className="print-hide space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#0E1B33]/55">
                  Session Receipts ({proofs.length})
                </div>
                {proofs.map((proof) => (
                  <div
                    key={proof.id}
                    className="rounded-xl border-2 border-[#0E1B33] bg-white p-3.5 shadow-[0_3px_0_#0E1B33]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#0E1B33]">{proof.title}</div>
                        <div className="text-[11px] text-[#0E1B33]/65">{proof.subtitle}</div>
                      </div>
                      {proof.amountFormatted && (
                        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#0E1B33]">
                          ${Number(proof.amountFormatted).toLocaleString('en-US')}
                        </span>
                      )}
                    </div>

                    {proof.kind === 'confirmed' ? (
                      <div className="mt-2 flex items-center justify-between border-t border-[#0E1B33]/10 pt-2">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#0A7C6E]">
                          CONFIRMED{proof.ledger ? ` · #${proof.ledger}` : ''}
                        </span>
                        {proof.explorerUrl && (
                          <a
                            href={proof.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#3B4B7A] underline hover:text-[#0E1B33]"
                          >
                            {proof.txHash ? shortHash(proof.txHash, 6, 4) : 'Explorer'}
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
                          {proof.errorCode ?? 'SimulationFailed'}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

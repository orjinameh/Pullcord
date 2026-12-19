'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, ExternalLink, Printer, Shield } from 'lucide-react';
import { IsoStage } from '@/components/three-d';
import { MLDSA_CONTEXT } from '@/lib/pullcord/crypto';
import { shortHash, type ProofRecord } from '@/lib/proof-model';

interface ProofsTabProps {
  isActive: boolean;
  proofs: ProofRecord[];
  rescueFingerprint: string;
  vaultContractId: string;
  mode: 'live' | 'replay';
}

export function ProofsTab({
  isActive,
  proofs,
  rescueFingerprint,
  vaultContractId,
  mode,
}: ProofsTabProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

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
    <div className="mx-auto my-auto flex w-full max-w-6xl flex-col items-center gap-5 px-4 py-6 sm:px-6 lg:gap-6">
      <div className="text-center print-hide">
        <h2 className="font-display text-balance text-3xl font-extrabold tracking-tight text-[#0E1B33] sm:text-5xl">
          Every step is on the ledger.
        </h2>
        <p className="mt-1.5 text-sm text-[#0E1B33]/70">
          {mode === 'replay'
            ? 'Confirmed transactions and simulated rejections from deployments/testnet.json.'
            : 'Real proofs captured from your live Stellar Testnet session.'}
        </p>
      </div>

      <div className="grid w-full max-w-5xl grid-cols-1 items-center gap-6 lg:grid-cols-12">
        <div className="print-hide lg:col-span-7">
          <IsoStage
            isActive={isActive}
            maxTilt={4}
            label="Fanned stack of receipt cards linking each confirmed Stellar Testnet transaction and labeling simulated on-chain rejections."
            className="w-full"
          >
            <div className="grid w-full max-w-[540px] grid-cols-1 gap-2.5 sm:grid-cols-2">
              {proofs.map((proof, idx) => {
                const isHovered = hoveredIdx === idx;
                const tiltDeg = idx % 2 === 0 ? -1.4 : 1.4;
                return (
                  <motion.div
                    key={proof.id}
                    initial={{ opacity: 0, y: 18, rotate: tiltDeg * 2 }}
                    animate={{
                      opacity: 1,
                      y: isHovered ? -6 : 0,
                      rotate: isHovered ? 0 : tiltDeg,
                      scale: isHovered ? 1.03 : 1,
                    }}
                    transition={{ type: 'spring', stiffness: 240, damping: 20, delay: idx * 0.05 }}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className={`relative flex flex-col justify-between gap-2 rounded-xl border-2 border-[#0E1B33] bg-white p-3.5 text-left transition-shadow ${
                      isHovered ? 'z-20 shadow-[0_8px_0_#0E1B33]' : 'z-10 shadow-[0_3px_0_#0E1B33]'
                    }`}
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
                      <div className="flex items-center justify-between gap-2 border-t border-[#0E1B33]/10 pt-2">
                        <span className="text-[10px] font-bold tracking-wide text-[#0A7C6E]">
                          CONFIRMED{proof.ledger ? ` · #${proof.ledger}` : ''}
                        </span>
                        {proof.explorerUrl && (
                          <a
                            href={proof.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#3B4B7A] underline hover:text-[#0E1B33]"
                          >
                            {proof.txHash ? shortHash(proof.txHash, 5, 4) : 'View'}
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-0.5 border-t border-[#0E1B33]/10 pt-2">
                        <span className="text-[10px] font-bold tracking-wide text-[#C93829]">
                          Rejected on-chain (simulation)
                        </span>
                        <span className="font-mono text-[10px] text-[#0E1B33]/75">
                          {proof.errorCode ?? 'SimulationFailed'}
                        </span>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </IsoStage>
        </div>

        <div className="flex justify-center lg:col-span-5">
          <IsoStage
            isActive={isActive}
            maxTilt={7}
            label="Printable post-quantum ML-DSA-65 Rescue Card displaying the SHA-256 fingerprint, algorithm parameters, and context."
            className="w-full"
          >
            <div
              id="printable-rescue-card"
              className="relative w-full max-w-[380px] overflow-hidden rounded-2xl border-2 border-[#0E1B33] bg-white p-5 shadow-[0_8px_0_#0E1B33]"
            >
              <div className="flex items-center justify-between gap-3 border-b-2 border-[#0E1B33]/12 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] text-white shadow-[0_2px_0_#0E1B33]">
                    <Shield className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="font-display text-lg font-extrabold leading-none text-[#0E1B33]">
                      Rescue Card
                    </div>
                    <div className="mt-1 font-mono text-[10px] font-medium text-[#0E1B33]/65">
                      ML-DSA-65 · FIPS 204 · CAP-0087
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <div className="text-[11px] font-semibold text-[#0E1B33]/60">
                  SHA-256 rescue key fingerprint
                </div>
                <div className="mt-1.5 break-all rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] p-3 font-mono text-[11px] font-semibold leading-relaxed text-[#0E1B33]">
                  {rescueFingerprint}
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg border border-[#0E1B33]/15 bg-[#F8FAFC] px-2.5 py-2">
                  <div className="text-[#0E1B33]/55">Sizes</div>
                  <div className="font-mono font-semibold text-[#0E1B33]">1,952 B / 3,309 B</div>
                </div>
                <div className="rounded-lg border border-[#0E1B33]/15 bg-[#F8FAFC] px-2.5 py-2">
                  <div className="text-[#0E1B33]/55">Context</div>
                  <div className="font-mono font-semibold text-[#0E1B33]">{MLDSA_CONTEXT}</div>
                </div>
              </div>

              <div className="mt-3 text-[11px] text-[#0E1B33]/60">
                Vault: <span className="font-mono text-[#0E1B33]">{shortHash(vaultContractId, 8, 6)}</span>
              </div>

              <p className="mt-3 border-t border-[#0E1B33]/10 pt-2.5 text-[10px] leading-snug text-[#0E1B33]/55">
                Stellar Testnet · Throwaway demo keys run in your browser. Do not reuse this card for real funds.
              </p>

              <div className="print-hide mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 text-xs font-bold text-[#0E1B33] shadow-[0_3px_0_#0E1B33] transition-all hover:bg-white active:translate-y-0.5 active:shadow-[0_1px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#10B5A0]" aria-hidden="true" />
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
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3.5 py-2 text-xs font-bold text-white shadow-[0_3px_0_rgba(14,27,51,0.4)] transition-all hover:bg-[#1E2F54] active:translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Print
                </button>
              </div>
            </div>
          </IsoStage>
        </div>
      </div>
    </div>
  );
}

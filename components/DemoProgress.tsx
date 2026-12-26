'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

export interface SetupStage {
  step: number;
  total: number;
  label: string;
  /** When the first stage and the current stage were reported, used to estimate the time left. */
  firstAt: number;
  stageAt: number;
}

/**
 * Shown while the demo waits on Testnet. The bar follows the stages the server actually reports, and
 * the estimate comes from how long this run's finished stages took.
 */
export function DemoProgress({ label, stage }: { label: string; stage: SetupStage | null }) {
  const [clock, setClock] = useState({ startedAt: 0, now: 0 });

  useEffect(() => {
    const startedAt = Date.now();
    const id = window.setInterval(() => setClock({ startedAt, now: Date.now() }), 500);
    return () => window.clearInterval(id);
  }, []);

  const elapsed = Math.floor((clock.now - clock.startedAt) / 1000);

  // Two finished stages are needed before an estimate means anything.
  let timeLeft: string | null = null;
  if (stage && stage.step > 2) {
    const perStage = (stage.stageAt - stage.firstAt) / (stage.step - 1);
    const sinceStage = Math.max(0, clock.now - stage.stageAt);
    const left = Math.ceil((perStage * (stage.total - stage.step + 1) - sinceStage) / 1000);
    timeLeft = left > 1 ? `about ${left}s left` : 'almost done';
  }

  return (
    <div className="w-full max-w-md rounded-2xl border-2 border-[#0E1B33] bg-white px-4 py-3 text-xs text-[#0E1B33] shadow-[0_3px_0_#0E1B33]">
      <div className="flex items-start gap-2">
        <Loader2
          className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#FF5A47] motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span role="status" className="min-w-0 flex-1 font-bold">
          {stage ? stage.label : label}
        </span>
        <span className="shrink-0 font-mono tabular-nums text-[#0E1B33]/70">{elapsed}s</span>
      </div>
      {stage && (
        <>
          <div
            role="progressbar"
            aria-label="Demo setup"
            aria-valuemin={0}
            aria-valuemax={stage.total}
            aria-valuenow={stage.step - 1}
            className="mt-2 flex gap-1"
          >
            {Array.from({ length: stage.total }, (_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 rounded-full ${
                  i < stage.step - 1
                    ? 'bg-[#10B5A0]'
                    : i === stage.step - 1
                      ? 'animate-pulse bg-[#FFCC66] motion-reduce:animate-none'
                      : 'bg-[#0E1B33]/10'
                }`}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between gap-2 text-[11px] text-[#0E1B33]/70">
            <span>
              Testnet transaction {stage.step} of {stage.total}
            </span>
            {timeLeft && <span className="font-semibold tabular-nums">{timeLeft}</span>}
          </div>
          <p className="mt-1 text-[11px] text-[#0E1B33]/60">
            One-time setup: your own vaults are being created on Stellar Testnet.
          </p>
        </>
      )}
    </div>
  );
}

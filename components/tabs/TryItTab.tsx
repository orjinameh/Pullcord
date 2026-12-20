'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  Coffee,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  IsoBlock,
  IsoStage,
  Coin3D,
  Key3D,
  Shield3D,
  Lock3D,
  Tube3D,
  Cord3D,
  CountUpNumber,
} from '@/components/three-d';
import { formatTokenAmount } from '@/lib/pullcord/crypto';
import type { RunState } from '@/lib/proof-model';

interface TryItTabProps {
  isActive: boolean;
  mode: 'live' | 'replay';
  sponsorLow?: boolean;
  runState: RunState;
  busy: boolean;
  busyLabel: string | null;
  error: string | null;
  onDismissError: () => void;
  onStepOne: () => void;
  onStepTwo: () => void;
  onStepThree: () => void;
  onReset: () => void;
}

const STEPS = [
  { id: 1, title: 'Hand the thief the key', meta: '$4,500' },
  { id: 2, title: 'Pull the cord', meta: 'ML-DSA-65' },
  { id: 3, title: 'Try the stolen key again', meta: '$5' },
] as const;

const WIDE_QUERY = '(min-width: 768px)';
function subscribeWide(cb: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
function getWideSnapshot() {
  if (typeof window === 'undefined') return true;
  return window.matchMedia(WIDE_QUERY).matches;
}
function getWideServerSnapshot() {
  return true;
}

export function TryItTab({
  isActive,
  mode,
  sponsorLow = false,
  runState,
  busy,
  busyLabel,
  error,
  onDismissError,
  onStepOne,
  onStepTwo,
  onStepThree,
  onReset,
}: TryItTabProps) {
  const isWideStage = useSyncExternalStore(subscribeWide, getWideSnapshot, getWideServerSnapshot);
  const { step, balances, frozen, delaySecs, executeAfter, initialFastSpendProof } = runState;
  const [tick, setTick] = useState<{ key: string; remaining: number }>({
    key: '',
    remaining: delaySecs,
  });
  const timerKey = `${step}:${mode}:${executeAfter ?? ''}:${delaySecs}`;

  useEffect(() => {
    if (step !== 1) return;
    const computeLive = () => {
      const now = Math.floor(Date.now() / 1000);
      return executeAfter ? Math.max(0, executeAfter - now) : delaySecs;
    };

    let localRemaining = delaySecs;
    const id = window.setInterval(() => {
      if (mode === 'live' && executeAfter) {
        setTick({ key: timerKey, remaining: computeLive() });
      } else {
        localRemaining = localRemaining > 0 ? localRemaining - 1 : 0;
        setTick({ key: timerKey, remaining: localRemaining });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [step, mode, executeAfter, delaySecs, timerKey]);

  const countdown = step !== 1 ? delaySecs : tick.key === timerKey ? tick.remaining : delaySecs;

  const countdownPct = useMemo(() => {
    if (delaySecs <= 0) return 0;
    return Math.max(0, Math.min(1, countdown / delaySecs));
  }, [countdown, delaySecs]);

  const ringCircumference = 2 * Math.PI * 19;
  const ringOffset = ringCircumference * (1 - countdownPct);

  const oldNum = Number(formatTokenAmount(balances.oldAccountRaw, 7));
  const safeNum = Number(formatTokenAmount(balances.safeHavenRaw, 7));
  const thiefNum = Number(formatTokenAmount(balances.thiefRaw, 7));
  const sweptFormatted = runState.sweptAmountRaw
    ? formatTokenAmount(runState.sweptAmountRaw, 7)
    : null;

  const currentActionStep = Math.min(3, step + 1) as 1 | 2 | 3;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-col gap-2">
        {mode === 'replay' && (
          <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#0E1B33] bg-[#FFF4DC] px-3.5 py-2 text-xs font-medium text-[#0E1B33] shadow-[0_2px_0_#0E1B33]">
            <span>
              {sponsorLow ? (
                <>
                  <strong>Sponsor temporarily low:</strong> The demo sponsor is temporarily low on test XLM. Showing the verified replay instead.
                </>
              ) : (
                <>
                  <strong>Verified Replay:</strong> Read-only replay of a confirmed Testnet run. Every hash and balance comes from{' '}
                  <span className="font-mono">deployments/testnet.json</span>.
                </>
              )}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="list"
            aria-label="Simulation steps"
            className="no-scrollbar flex max-w-full flex-1 items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
          >
            {STEPS.map((s) => {
              const isDone = step >= s.id;
              const isCurrent = step + 1 === s.id;
              return (
                <div
                  key={s.id}
                  role="listitem"
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-xs transition-all duration-200 ${
                    isCurrent
                      ? 'border-[#0E1B33] bg-white font-semibold text-[#0E1B33] shadow-[0_3px_0_#0E1B33]'
                      : isDone
                        ? 'border-[#10B5A0] bg-[#10B5A0]/12 font-medium text-[#0A5E53]'
                        : 'border-[#0E1B33]/15 bg-white/55 text-[#0E1B33]/55'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      isDone
                        ? 'bg-[#10B5A0] text-white'
                        : isCurrent
                          ? 'bg-[#FF5A47] text-white'
                          : 'bg-[#0E1B33]/12 text-[#0E1B33]/65'
                    }`}
                  >
                    {s.id}
                  </span>
                  <span className="whitespace-nowrap">{s.title}</span>
                  <span className="hidden font-mono text-[11px] opacity-70 sm:inline">{s.meta}</span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onReset}
            disabled={busy}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-[#0E1B33]/25 bg-white/75 px-3 py-1.5 text-xs font-semibold text-[#0E1B33] transition-all hover:border-[#0E1B33] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] disabled:opacity-45 sm:min-h-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="my-1.5 flex items-start justify-between gap-3 rounded-xl border-2 border-[#0E1B33] bg-[#FFE8E5] px-3.5 py-2 text-xs text-[#0E1B33] shadow-[0_3px_0_#0E1B33]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C93829]" aria-hidden="true" />
              <span className="break-all font-medium">{error}</span>
            </div>
            <button type="button" onClick={onDismissError} className="shrink-0 font-semibold underline hover:text-[#C93829]">
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative flex min-h-0 flex-1 items-center justify-center py-2">
        <IsoStage
          isActive={isActive}
          maxTilt={5}
          designWidth={isWideStage ? 750 : 420}
          designHeight={isWideStage ? 270 : 425}
          maxScale={isWideStage ? 1.04 : 1}
          label="Interactive comparison showing a standard Stellar wallet losing funds when stolen, and a PullCord vault catching the transfer in a holding lane until the emergency cord sweeps funds to a Safe Haven."
          className="w-full"
        >
          <div className="flex flex-col items-center justify-center gap-5 md:flex-row md:items-end md:gap-9">
            <div className="relative flex flex-col items-center">
              <span className="mb-3 text-xs font-semibold tracking-tight text-[#0E1B33]/70">
                Standard wallet
              </span>

              <div className="relative flex items-end gap-3">
                <div className={step === 0 ? 'anim-bob-slow' : ''}>
                  <IsoBlock width={138} height={118} depth={24} hue={step >= 1 ? 'slate' : 'white'} radius={16}>
                    <div className="flex flex-col items-center gap-1.5 px-2 text-center">
                      <Lock3D size={38} hue={step >= 1 ? 'slate' : 'coral'} locked={false} />
                      <span className="text-[11px] font-bold tracking-tight text-[#0E1B33]">Single key</span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#0E1B33]/80">
                        ${oldNum.toLocaleString('en-US')}
                      </span>
                    </div>
                  </IsoBlock>
                </div>

                <motion.div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[106px] top-[34px] z-20 flex gap-1"
                  animate={
                    step >= 1
                      ? { x: 64, y: -12, opacity: 1, scale: 0.9 }
                      : { x: 0, y: 0, opacity: 0, scale: 0.6 }
                  }
                  transition={{ type: 'spring', stiffness: 180, damping: 18 }}
                >
                  <Coin3D size={28} hue="coral" spin={false} />
                </motion.div>

                <div className="flex flex-col items-center">
                  <IsoBlock width={92} height={84} depth={18} hue={step >= 1 ? 'coral' : 'ink'} radius={14}>
                    <div className="flex flex-col items-center gap-1 px-1 text-center text-white">
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">Thief</span>
                      <span className="font-mono text-xs font-bold tabular-nums">
                        ${thiefNum.toLocaleString('en-US')}
                      </span>
                    </div>
                  </IsoBlock>
                </div>
              </div>

              <div className="mt-3 h-5 text-center text-[11px] font-medium">
                {step >= 1 ? (
                  <span className="font-semibold text-[#C93829]">Drained in one block — no undo</span>
                ) : (
                  <span className="text-[#0E1B33]/55">No holding lane or rescue key</span>
                )}
              </div>
            </div>

            <div aria-hidden="true" className="h-px w-64 bg-[#0E1B33]/12 md:h-44 md:w-px md:self-center" />

            <div className="relative flex flex-col items-center">
              <div className="mb-3 flex items-center gap-2">
                <span className="text-xs font-semibold tracking-tight text-[#0E1B33]">PullCord vault</span>
                {initialFastSpendProof.explorerUrl ? (
                  <a
                    href={initialFastSpendProof.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-[#0E1B33] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] transition-transform hover:-translate-y-0.5"
                    title="View settled $15 fast-lane spend on Stellar Expert"
                  >
                    <Coffee className="h-3 w-3 text-[#10B5A0]" aria-hidden="true" />
                    <span className="font-mono tabular-nums">${initialFastSpendProof.amountFormatted ?? '15'}</span>
                    <span>fast</span>
                    <ExternalLink className="h-2.5 w-2.5 opacity-65" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#0E1B33] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0E1B33]">
                    <Coffee className="h-3 w-3 text-[#10B5A0]" aria-hidden="true" />
                    <span className="font-mono tabular-nums">${initialFastSpendProof.amountFormatted ?? '15'}</span>
                  </span>
                )}
              </div>

              <div className="relative flex items-end gap-3">
                <div className="relative flex flex-col items-center">
                  <div className="absolute -right-8 -top-12 z-30">
                    <Cord3D
                      length={58}
                      draggable={step === 1}
                      pulled={step >= 2}
                      pending={busy && step === 1}
                      disabled={step !== 1 || busy}
                      onPull={onStepTwo}
                      label="Pull emergency cord to cancel transfer and sweep funds"
                    />
                  </div>

                  <AnimatePresence>
                    {step >= 3 && (
                      <motion.div
                        key="bounced-key"
                        initial={{ x: -34, y: 0, rotate: -10, opacity: 0 }}
                        animate={{
                          x: [-34, 8, -22],
                          y: [0, 0, 14],
                          rotate: [-10, 0, -28],
                          opacity: 1,
                        }}
                        transition={{ duration: 0.65, ease: 'easeOut' }}
                        className="pointer-events-none absolute -left-10 top-10 z-30"
                      >
                        <Key3D size={56} hue="coral" snapped />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <AnimatePresence>
                    {step === 1 && (
                      <motion.div
                        key="bypass-badge"
                        initial={{ opacity: 0, y: 8, scale: 0.88 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.9 }}
                        className="absolute -top-7 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border-2 border-[#0E1B33] bg-[#0E1B33] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.3)]"
                      >
                        Bypass blocked
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <AnimatePresence>
                    {step >= 3 && (
                      <motion.div
                        key="revoked-badge"
                        initial={{ opacity: 0, y: 8, scale: 0.88 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute -top-7 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border-2 border-[#0E1B33] bg-[#FF5A47] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-[0_2px_0_#0E1B33]"
                      >
                        HotKeyRevoked
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className={busy ? '' : 'anim-bob-slow'}>
                    <IsoBlock width={136} height={118} depth={24} hue={frozen ? 'ink' : 'vault'} radius={16}>
                      <div className="flex flex-col items-center gap-1.5 text-center">
                        <Lock3D size={40} hue={frozen ? 'teal' : 'amber'} locked={frozen || step === 1} />
                        <span className="text-[11px] font-bold tracking-tight text-white">
                          {frozen ? 'Frozen' : 'Protected'}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-white/85">
                          ${Number(formatTokenAmount(balances.vaultRaw, 7)).toLocaleString('en-US')}
                        </span>
                      </div>
                    </IsoBlock>
                  </div>

                  {step >= 2 && step < 3 && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="mt-2 flex items-center gap-1"
                    >
                      <Key3D size={46} hue="coral" snapped />
                    </motion.div>
                  )}
                </div>

                <div className="relative mb-6 flex flex-col items-center gap-2">
                  <Tube3D width={126} height={52} tint={step === 1 ? 'amber' : step >= 2 ? 'teal' : 'slate'}>
                    <motion.div
                      animate={
                        step === 1
                          ? { x: 0, y: busy ? -4 : 0, opacity: 1, scale: 1 }
                          : step >= 2
                            ? { x: 64, y: -14, opacity: 0, scale: 0.7 }
                            : { x: -30, opacity: 0.35, scale: 0.8 }
                      }
                      transition={{ type: 'spring', stiffness: 190, damping: 18 }}
                      className="flex items-center gap-1"
                    >
                      <Coin3D size={28} hue="amber" spin={step === 1} />
                      <Coin3D size={24} hue="amber" spin={false} />
                    </motion.div>
                  </Tube3D>

                  {step === 1 && (
                    <div className="flex items-center gap-1.5 rounded-lg border-2 border-[#0E1B33] bg-white px-2.5 py-1 shadow-[0_2px_0_#0E1B33]">
                      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                        <circle cx="22" cy="22" r="19" fill="none" stroke="#EEF3F8" strokeWidth="4.5" />
                        <circle
                          cx="22"
                          cy="22"
                          r="19"
                          fill="none"
                          stroke="#F5A524"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          transform="rotate(-90 22 22)"
                          style={{ transition: 'stroke-dashoffset 0.8s linear' }}
                        />
                        <text x="22" y="26" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0E1B33" className="font-mono">
                          {countdown}s
                        </text>
                      </svg>
                      <div className="text-[10px] leading-tight">
                        <div className="font-bold text-[#0E1B33]">Held</div>
                        <div className="text-[#0E1B33]/65">Safe to pull</div>
                      </div>
                    </div>
                  )}

                  {step >= 2 && sweptFormatted && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="rounded-lg border-2 border-[#0E1B33] bg-[#10B5A0] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-[0_2px_0_#0E1B33]"
                    >
                      Swept ${Number(sweptFormatted).toLocaleString('en-US')}
                    </motion.div>
                  )}
                </div>

                <div className={step >= 2 ? 'anim-bob' : ''}>
                  <IsoBlock width={106} height={102} depth={20} hue={step >= 2 ? 'teal' : 'slate'} radius={16}>
                    <div className="flex flex-col items-center gap-1 px-1 text-center">
                      <Shield3D size={38} hue="teal" checked={step >= 2} />
                      <span className={`text-[10px] font-bold ${step >= 2 ? 'text-white' : 'text-[#0E1B33]'}`}>
                        Safe Haven
                      </span>
                      <span className={`font-mono text-xs font-bold tabular-nums ${step >= 2 ? 'text-white' : 'text-[#0E1B33]/80'}`}>
                        ${safeNum.toLocaleString('en-US')}
                      </span>
                    </div>
                  </IsoBlock>
                </div>
              </div>

              <div className="mt-3 h-5 text-center text-[11px] font-medium">
                {step === 0 && (
                  <span className="text-[#0E1B33]/55">Ready — large outflows pause for {delaySecs}s</span>
                )}
                {step === 1 && (
                  <span className="font-semibold text-[#B87308]">
                    Queued in holding lane — drag the cord down to cancel
                  </span>
                )}
                {step === 2 && (
                  <span className="font-semibold text-[#0A7C6E]">
                    Cancelled, hot key revoked, funds swept to Safe Haven
                  </span>
                )}
                {step >= 3 && (
                  <span className="font-semibold text-[#0A7C6E]">
                    Stolen key bounced off locked gate (HotKeyRevoked)
                  </span>
                )}
              </div>
            </div>
          </div>
        </IsoStage>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-center gap-3">
          {step === 0 && (
            <button
              type="button"
              onClick={onStepOne}
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-5 py-2.5 text-center text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/40 disabled:opacity-60 sm:w-auto sm:px-6"
            >
              {busy ? busyLabel ?? 'Working on Testnet…' : '1. Hand the thief the key ($4,500)'}
            </button>
          )}
          {step === 1 && (
            <button
              type="button"
              onClick={onStepTwo}
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-5 py-2.5 text-center text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/40 disabled:opacity-60 sm:w-auto sm:px-6"
            >
              {busy ? busyLabel ?? 'Signing ML-DSA-65…' : 'Pull the cord'}
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              onClick={onStepThree}
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] px-5 py-2.5 text-center text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B4B7A]/40 disabled:opacity-60 sm:w-auto sm:px-6"
            >
              {busy ? busyLabel ?? 'Testing stolen key…' : '3. Try the stolen key again ($5)'}
            </button>
          )}
          {step >= 3 && (
            <div className="inline-flex w-full flex-wrap items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] px-4 py-2.5 text-center text-xs font-bold text-white shadow-[0_3px_0_#0E1B33] sm:w-auto sm:px-5 sm:text-sm">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>All funds rescued — stolen key permanently rejected</span>
              <button
                type="button"
                onClick={onReset}
                className="min-h-[36px] rounded-lg bg-white/20 px-3 py-1 text-xs underline hover:bg-white/30 sm:ml-2 sm:min-h-0"
              >
                Run again
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-white px-2 py-2 shadow-[0_3px_0_#0E1B33] sm:px-3">
            <span className="truncate text-[10px] font-medium text-[#0E1B33]/60 sm:text-[11px]">Old account</span>
            <span className="text-sm font-bold tabular-nums text-[#0E1B33] sm:text-xl">
              <CountUpNumber value={oldNum} prefix="$" />
            </span>
          </div>
          <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#E8FAF7] px-2 py-2 shadow-[0_3px_0_#0E1B33] sm:px-3">
            <span className="flex items-center gap-1 truncate text-[10px] font-medium text-[#0A5E53] sm:text-[11px]">
              <ShieldCheck className="hidden h-3 w-3 shrink-0 sm:inline" aria-hidden="true" />
              Safe Haven
            </span>
            <span className="text-sm font-bold tabular-nums text-[#0A5E53] sm:text-xl">
              <CountUpNumber value={safeNum} prefix="$" />
            </span>
          </div>
          <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#FFF0EE] px-2 py-2 shadow-[0_3px_0_#0E1B33] sm:px-3">
            <span className="flex items-center gap-1 truncate text-[10px] font-medium text-[#A92A1D] sm:text-[11px]">
              <XCircle className="hidden h-3 w-3 shrink-0 sm:inline" aria-hidden="true" />
              Thief got
            </span>
            <span className="text-sm font-bold tabular-nums text-[#A92A1D] sm:text-xl">
              <CountUpNumber value={thiefNum} prefix="$" />
            </span>
          </div>
        </div>

        <span className="sr-only">Current step is {currentActionStep} of 3</span>
      </div>
    </div>
  );
}

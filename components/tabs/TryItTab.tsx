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

  const renderFastSpendPill = () =>
    initialFastSpendProof.explorerUrl ? (
      <a
        href={initialFastSpendProof.explorerUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#0E1B33] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] transition-transform hover:-translate-y-0.5"
        title="View settled $15 fast-lane spend on Stellar Expert"
      >
        <Coffee className="h-3 w-3 text-[#10B5A0]" aria-hidden="true" />
        <span className="font-mono tabular-nums">${initialFastSpendProof.amountFormatted ?? '15'}</span>
        <span>fast</span>
        <ExternalLink className="h-2.5 w-2.5 opacity-65" aria-hidden="true" />
      </a>
    ) : (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#0E1B33] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0E1B33]">
        <Coffee className="h-3 w-3 text-[#10B5A0]" aria-hidden="true" />
        <span className="font-mono tabular-nums">${initialFastSpendProof.amountFormatted ?? '15'}</span>
      </span>
    );

  const renderStatusBadgeSlot = () => (
    <div className="mb-3 flex min-h-[26px] items-center justify-center">
      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="bypass-badge"
            initial={{ opacity: 0, y: 6, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.92 }}
            className="whitespace-nowrap rounded-lg border-2 border-[#0E1B33] bg-[#0E1B33] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.3)]"
          >
            Bypass blocked
          </motion.div>
        )}
        {step >= 3 && (
          <motion.div
            key="revoked-badge"
            initial={{ opacity: 0, y: 6, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            className="whitespace-nowrap rounded-lg border-2 border-[#0E1B33] bg-[#FF5A47] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-[0_2px_0_#0E1B33]"
          >
            HotKeyRevoked
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  const renderHoldStatus = () => (
    <>
      {step === 1 && (
        <div className="flex items-center gap-2 rounded-lg border-2 border-[#0E1B33] bg-white px-2.5 py-1.5 shadow-[0_2px_0_#0E1B33]">
          <svg width="42" height="42" viewBox="0 0 44 44" aria-hidden="true" className="shrink-0">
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
          <div className="text-left text-[10px] leading-tight">
            <div className="font-bold text-[#0E1B33]">Held</div>
            <div className="text-[#0E1B33]/65">Safe to pull</div>
          </div>
        </div>
      )}

      {step >= 2 && sweptFormatted && (
        <motion.div
          initial={{ opacity: 0, scale: 0.88 }}
          animate={{ opacity: 1, scale: 1 }}
          className="whitespace-nowrap rounded-lg border-2 border-[#0E1B33] bg-[#10B5A0] px-2.5 py-1 text-[10px] font-bold text-white shadow-[0_2px_0_#0E1B33]"
        >
          Swept ${Number(sweptFormatted).toLocaleString('en-US')}
        </motion.div>
      )}
    </>
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pt-4 pb-8 sm:gap-6 sm:px-6 sm:py-5 lg:my-auto">
      <div className="flex flex-col gap-3">
        {mode === 'replay' && (
          <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#0E1B33] bg-[#FFF4DC] px-3.5 py-2 text-xs font-medium text-[#0E1B33] shadow-[0_2px_0_#0E1B33]">
            <span className="leading-snug">
              {sponsorLow ? (
                <>
                  <strong>Sponsor temporarily low:</strong> The demo sponsor is temporarily low on test XLM. Showing the verified replay instead.
                </>
              ) : (
                <>
                  <strong>Verified Replay:</strong> Read-only replay of a confirmed Testnet run. Every hash and balance comes from{' '}
                  <span className="font-mono break-all">deployments/testnet.json</span>.
                </>
              )}
            </span>
          </div>
        )}

        {/* Stepper: compact 3-row stack on phones so ALL 3 steps are always visible; horizontal row on sm+ */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="list"
            aria-label="Simulation steps"
            className="flex flex-col gap-1.5 sm:flex-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2"
          >
            {STEPS.map((s) => {
              const isDone = step >= s.id;
              const isCurrent = step + 1 === s.id;
              return (
                <div
                  key={s.id}
                  role="listitem"
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`flex items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-xs transition-all duration-200 sm:justify-start sm:py-1.5 ${
                    isCurrent
                      ? 'border-[#0E1B33] bg-white font-semibold text-[#0E1B33] shadow-[0_3px_0_#0E1B33]'
                      : isDone
                        ? 'border-[#10B5A0] bg-[#10B5A0]/12 font-medium text-[#0A5E53]'
                        : 'border-[#0E1B33]/15 bg-white/60 text-[#0E1B33]/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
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
                    <span className="leading-snug">{s.title}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] opacity-75">{s.meta}</span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onReset}
            disabled={busy}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-[#0E1B33]/25 bg-white/75 px-3 py-1.5 text-xs font-semibold text-[#0E1B33] transition-all hover:border-[#0E1B33] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] disabled:opacity-45 sm:inline-flex"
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
            className="flex items-start justify-between gap-3 rounded-xl border-2 border-[#0E1B33] bg-[#FFE8E5] px-3.5 py-2 text-xs text-[#0E1B33] shadow-[0_3px_0_#0E1B33]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C93829]" aria-hidden="true" />
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{error}</span>
            </div>
            <button type="button" onClick={onDismissError} className="shrink-0 font-semibold underline hover:text-[#C93829]">
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scene area: scaled with >= 16px margin on both sides */}
      <div className="relative flex w-full items-center justify-center py-2">
        <IsoStage
          isActive={isActive}
          maxTilt={5}
          designWidth={isWideStage ? 820 : 360}
          designHeight={isWideStage ? 310 : 570}
          maxScale={isWideStage ? 1.02 : 1}
          label="Interactive comparison showing a standard Stellar wallet losing funds when stolen, and a PullCord vault catching the transfer in a holding lane until the emergency cord sweeps funds to a Safe Haven."
          className="w-full"
        >
          {isWideStage ? (
            /* Tablet / Desktop side-by-side layout */
            <div className="flex w-[820px] items-center justify-center gap-7 px-3">
              {/* Standard wallet */}
              <div className="flex w-[250px] shrink-0 flex-col items-center">
                <span className="mb-3 text-xs font-semibold tracking-tight text-[#0E1B33]/70">
                  Standard wallet
                </span>
                <div className="mb-3 min-h-[26px]" aria-hidden="true" />

                <div className="relative flex items-end justify-center gap-3">
                  <div className={step === 0 ? 'anim-bob-slow' : ''}>
                    <IsoBlock width={132} height={114} depth={20} hue={step >= 1 ? 'slate' : 'white'} radius={16}>
                      <div className="flex flex-col items-center gap-1.5 px-2 text-center">
                        <Lock3D size={36} hue={step >= 1 ? 'slate' : 'coral'} locked={false} />
                        <span className="text-[11px] font-bold tracking-tight text-[#0E1B33]">Single key</span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#0E1B33]/80">
                          ${oldNum.toLocaleString('en-US')}
                        </span>
                      </div>
                    </IsoBlock>
                  </div>

                  <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[96px] top-[34px] z-20 flex gap-1"
                    animate={
                      step >= 1
                        ? { x: 60, y: -10, opacity: 1, scale: 0.9 }
                        : { x: 0, y: 0, opacity: 0, scale: 0.6 }
                    }
                    transition={{ type: 'spring', stiffness: 180, damping: 18 }}
                  >
                    <Coin3D size={26} hue="coral" spin={false} />
                  </motion.div>

                  <div className="flex flex-col items-center">
                    <IsoBlock width={88} height={82} depth={16} hue={step >= 1 ? 'coral' : 'ink'} radius={14}>
                      <div className="flex flex-col items-center gap-1 px-1 text-center text-white">
                        <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">Thief</span>
                        <span className="font-mono text-xs font-bold tabular-nums">
                          ${thiefNum.toLocaleString('en-US')}
                        </span>
                      </div>
                    </IsoBlock>
                  </div>
                </div>

                <div className="mt-4 h-5 text-center text-[11px] font-medium">
                  {step >= 1 ? (
                    <span className="font-semibold text-[#C93829]">Drained in one block — no undo</span>
                  ) : (
                    <span className="text-[#0E1B33]/55">No holding lane or rescue key</span>
                  )}
                </div>
              </div>

              <div aria-hidden="true" className="h-52 w-px shrink-0 bg-[#0E1B33]/12" />

              {/* PullCord vault — cord sits in its own dedicated column, never overlapping any label */}
              <div className="flex w-[476px] shrink-0 flex-col items-center">
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-xs font-semibold tracking-tight text-[#0E1B33]">PullCord vault</span>
                  {renderFastSpendPill()}
                </div>

                {renderStatusBadgeSlot()}

                <div className="relative flex items-start justify-center gap-3">
                  {/* Vault block */}
                  <div className="relative flex flex-col items-center pt-1">
                    <AnimatePresence>
                      {step >= 3 && (
                        <motion.div
                          key="bounced-key"
                          initial={{ x: -24, y: 0, rotate: -10, opacity: 0 }}
                          animate={{
                            x: [-24, 6, -16],
                            y: [0, 0, 12],
                            rotate: [-10, 0, -24],
                            opacity: 1,
                          }}
                          transition={{ duration: 0.65, ease: 'easeOut' }}
                          className="pointer-events-none absolute -left-8 top-10 z-30"
                        >
                          <Key3D size={46} hue="coral" snapped />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className={busy ? '' : 'anim-bob-slow'}>
                      <IsoBlock width={126} height={114} depth={20} hue={frozen ? 'ink' : 'vault'} radius={16}>
                        <div className="flex flex-col items-center gap-1.5 text-center">
                          <Lock3D size={36} hue={frozen ? 'teal' : 'amber'} locked={frozen || step === 1} />
                          <span className="text-[11px] font-bold tracking-tight text-white">
                            {frozen ? 'Frozen' : 'Protected'}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-white/85">
                            ${Number(formatTokenAmount(balances.vaultRaw, 7)).toLocaleString('en-US')}
                          </span>
                        </div>
                      </IsoBlock>
                    </div>
                  </div>

                  {/* Dedicated cord column — zero overlap with labels or blocks */}
                  <div className="flex w-[56px] shrink-0 flex-col items-center pt-1">
                    <Cord3D
                      length={38}
                      draggable={step === 1}
                      pulled={step >= 2}
                      pending={busy && step === 1}
                      disabled={step !== 1 || busy}
                      onPull={onStepTwo}
                      label="Pull emergency cord to cancel transfer and sweep funds"
                    />
                  </div>

                  {/* Holding tube + countdown/swept */}
                  <div className="flex w-[114px] shrink-0 flex-col items-center gap-2.5 pt-6">
                    <Tube3D width={108} height={48} tint={step === 1 ? 'amber' : step >= 2 ? 'teal' : 'slate'}>
                      <motion.div
                        animate={
                          step === 1
                            ? { x: 0, y: busy ? -4 : 0, opacity: 1, scale: 1 }
                            : step >= 2
                              ? { x: 56, y: -12, opacity: 0, scale: 0.7 }
                              : { x: -24, opacity: 0.35, scale: 0.8 }
                        }
                        transition={{ type: 'spring', stiffness: 190, damping: 18 }}
                        className="flex items-center gap-1"
                      >
                        <Coin3D size={24} hue="amber" spin={step === 1} />
                        <Coin3D size={22} hue="amber" spin={false} />
                      </motion.div>
                    </Tube3D>
                    {renderHoldStatus()}
                  </div>

                  {/* Safe Haven */}
                  <div className={`pt-2 ${step >= 2 ? 'anim-bob' : ''}`}>
                    <IsoBlock width={98} height={96} depth={16} hue={step >= 2 ? 'teal' : 'slate'} radius={16}>
                      <div className="flex flex-col items-center gap-1 px-1 text-center">
                        <Shield3D size={34} hue="teal" checked={step >= 2} />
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

                <div className="mt-4 h-5 text-center text-[11px] font-medium">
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
          ) : (
            /* Mobile stacked layout: strictly within 360px, cord sits in its own dedicated row below the blocks */
            <div className="flex w-[360px] flex-col items-center px-2 py-2">
              {/* Standard wallet */}
              <div className="flex w-full flex-col items-center">
                <span className="mb-3 text-xs font-semibold tracking-tight text-[#0E1B33]/75">
                  Standard wallet
                </span>

                <div className="relative flex items-end justify-center gap-4">
                  <div className={step === 0 ? 'anim-bob-slow' : ''}>
                    <IsoBlock width={124} height={108} depth={18} hue={step >= 1 ? 'slate' : 'white'} radius={16}>
                      <div className="flex flex-col items-center gap-1 px-2 text-center">
                        <Lock3D size={34} hue={step >= 1 ? 'slate' : 'coral'} locked={false} />
                        <span className="text-[11px] font-bold tracking-tight text-[#0E1B33]">Single key</span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#0E1B33]/80">
                          ${oldNum.toLocaleString('en-US')}
                        </span>
                      </div>
                    </IsoBlock>
                  </div>

                  <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[92px] top-[32px] z-20 flex gap-1"
                    animate={
                      step >= 1
                        ? { x: 52, y: -10, opacity: 1, scale: 0.9 }
                        : { x: 0, y: 0, opacity: 0, scale: 0.6 }
                    }
                    transition={{ type: 'spring', stiffness: 180, damping: 18 }}
                  >
                    <Coin3D size={24} hue="coral" spin={false} />
                  </motion.div>

                  <div className="flex flex-col items-center">
                    <IsoBlock width={90} height={82} depth={16} hue={step >= 1 ? 'coral' : 'ink'} radius={14}>
                      <div className="flex flex-col items-center gap-1 px-1 text-center text-white">
                        <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">Thief</span>
                        <span className="font-mono text-xs font-bold tabular-nums">
                          ${thiefNum.toLocaleString('en-US')}
                        </span>
                      </div>
                    </IsoBlock>
                  </div>
                </div>

                <div className="mt-3 text-center text-[11px] font-medium">
                  {step >= 1 ? (
                    <span className="font-semibold text-[#C93829]">Drained in one block — no undo</span>
                  ) : (
                    <span className="text-[#0E1B33]/55">No holding lane or rescue key</span>
                  )}
                </div>
              </div>

              <div aria-hidden="true" className="my-4 h-px w-64 bg-[#0E1B33]/12" />

              {/* PullCord vault */}
              <div className="flex w-full flex-col items-center">
                <div className="mb-2 flex items-center justify-center gap-2">
                  <span className="text-xs font-semibold tracking-tight text-[#0E1B33]">PullCord vault</span>
                  {renderFastSpendPill()}
                </div>

                {renderStatusBadgeSlot()}

                {/* Row 1: Vault -> Tube -> Safe Haven (total 316px + extrusion inside 360px) */}
                <div className="relative flex w-full items-center justify-center gap-3">
                  <div className={`relative ${busy ? '' : 'anim-bob-slow'}`}>
                    <IsoBlock width={112} height={106} depth={16} hue={frozen ? 'ink' : 'vault'} radius={15}>
                      <div className="flex flex-col items-center gap-1 text-center">
                        <Lock3D size={32} hue={frozen ? 'teal' : 'amber'} locked={frozen || step === 1} />
                        <span className="text-[11px] font-bold tracking-tight text-white">
                          {frozen ? 'Frozen' : 'Protected'}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-white/85">
                          ${Number(formatTokenAmount(balances.vaultRaw, 7)).toLocaleString('en-US')}
                        </span>
                      </div>
                    </IsoBlock>
                  </div>

                  <Tube3D width={82} height={44} tint={step === 1 ? 'amber' : step >= 2 ? 'teal' : 'slate'}>
                    <motion.div
                      animate={
                        step === 1
                          ? { x: 0, y: busy ? -4 : 0, opacity: 1, scale: 1 }
                          : step >= 2
                            ? { x: 42, y: -10, opacity: 0, scale: 0.7 }
                            : { x: -18, opacity: 0.35, scale: 0.8 }
                      }
                      transition={{ type: 'spring', stiffness: 190, damping: 18 }}
                      className="flex items-center gap-1"
                    >
                      <Coin3D size={22} hue="amber" spin={step === 1} />
                      <Coin3D size={18} hue="amber" spin={false} />
                    </motion.div>
                  </Tube3D>

                  <div className={step >= 2 ? 'anim-bob' : ''}>
                    <IsoBlock width={94} height={94} depth={16} hue={step >= 2 ? 'teal' : 'slate'} radius={15}>
                      <div className="flex flex-col items-center gap-1 px-1 text-center">
                        <Shield3D size={32} hue="teal" checked={step >= 2} />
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

                {/* Row 2: Dedicated Cord + Status row below the blocks (zero overlap with labels or blocks!) */}
                <div className="mt-5 flex w-full items-start justify-center gap-5">
                  <Cord3D
                    length={36}
                    draggable={step === 1}
                    pulled={step >= 2}
                    pending={busy && step === 1}
                    disabled={step !== 1 || busy}
                    onPull={onStepTwo}
                    label="Pull emergency cord to cancel transfer and sweep funds"
                  />

                  <div className="flex min-h-[100px] max-w-[180px] flex-col items-start justify-center gap-2 pt-1 text-left">
                    {step === 0 && (
                      <span className="text-[11px] leading-snug text-[#0E1B33]/60">
                        Ready — large outflows pause for {delaySecs}s
                      </span>
                    )}
                    {step === 1 && (
                      <>
                        {renderHoldStatus()}
                        <span className="text-[11px] font-semibold leading-snug text-[#B87308]">
                          Drag the coral cord down to cancel
                        </span>
                      </>
                    )}
                    {step === 2 && (
                      <>
                        {renderHoldStatus()}
                        <span className="text-[11px] font-semibold leading-snug text-[#0A7C6E]">
                          Cancelled, hot key revoked, funds swept
                        </span>
                      </>
                    )}
                    {step >= 3 && (
                      <>
                        {renderHoldStatus()}
                        <div className="flex items-center gap-2">
                          <Key3D size={34} hue="coral" snapped />
                          <span className="text-[11px] font-semibold leading-snug text-[#0A7C6E]">
                            Stolen key bounced (HotKeyRevoked)
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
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

        {/* Small Reset link below the stage on phones (keeps stepper uncrowded) */}
        <div className="flex justify-center sm:hidden">
          <button
            type="button"
            onClick={onReset}
            disabled={busy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#0E1B33]/65 underline underline-offset-2 hover:text-[#0E1B33] disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset demo
          </button>
        </div>

        <span className="sr-only">Current step is {currentActionStep} of 3</span>
      </div>
    </div>
  );
}

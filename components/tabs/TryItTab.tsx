'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import {
  AlertCircle,
  Coffee,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  CoinIllustration,
  CountUpNumber,
  DraggablePullCord,
  HoldingCountdownBadge,
  HoldingTubeIllustration,
  KeyIllustration,
  SafeHavenIllustration,
  StrongboxIllustration,
  ThiefIllustration,
  VaultIllustration,
  type VaultLampStatus,
} from '@/components/illustrations';
import { DemoProgress, type SetupStage } from '@/components/DemoProgress';
import { formatTokenAmount } from '@/lib/pullcord/crypto';
import type { RunState } from '@/lib/proof-model';

interface TryItTabProps {
  isActive: boolean;
  mode: 'live' | 'replay';
  sponsorLow?: boolean;
  /** True until the health check has said whether Testnet is available. */
  checking: boolean;
  runState: RunState;
  busy: boolean;
  busyLabel: string | null;
  setupStage: SetupStage | null;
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

export function TryItTab({
  isActive,
  mode,
  sponsorLow = false,
  checking,
  runState,
  busy,
  busyLabel,
  setupStage,
  error,
  onDismissError,
  onStepOne,
  onStepTwo,
  onStepThree,
  onReset,
}: TryItTabProps) {
  const prefersReducedMotion = useReducedMotionSafe();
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

  const oldNum = Number(formatTokenAmount(balances.oldAccountRaw, 7));
  const vaultNum = Number(formatTokenAmount(balances.vaultRaw, 7));
  const safeNum = Number(formatTokenAmount(balances.safeHavenRaw, 7));
  const thiefNum = Number(formatTokenAmount(balances.thiefRaw, 7));
  const sweptFormatted = runState.sweptAmountRaw
    ? formatTokenAmount(runState.sweptAmountRaw, 7)
    : null;

  const currentActionStep = Math.min(3, step + 1) as 1 | 2 | 3;
  const lampStatus: VaultLampStatus = frozen
    ? 'frozen'
    : step === 1
      ? 'holding'
      : 'protected';
  const dialAngle = frozen ? 135 : step === 1 ? 45 : 0;

  return (
    <div
      className={`mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pt-4 pb-8 sm:gap-6 sm:px-6 sm:py-5 lg:my-auto ${
        !isActive ? 'tab-paused' : ''
      }`}
    >
      <div className="flex flex-col gap-3">
        {mode === 'replay' && !checking && (
          <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#0E1B33] bg-[#FFF4DC] px-3.5 py-2 text-xs font-medium text-[#0E1B33] shadow-[0_2px_0_#0E1B33]">
            <span className="leading-snug">
              {sponsorLow ? (
                <>
                  <strong>Sponsor temporarily low:</strong> The demo sponsor is temporarily low on test XLM. Showing the verified replay instead.
                </>
              ) : (
                <>
                  <strong>Verified Replay:</strong> Read-only replay of a confirmed Testnet run. Every hash and balance comes from{' '}
                  <span className="break-all font-mono">deployments/testnet.json</span>.
                </>
              )}
            </span>
          </div>
        )}

        {/* Stepper: compact 3-row stack on phones so ALL 3 steps are visible; horizontal row on sm+ */}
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

      {/* Two clearly separated front-view illustration rows: stacked on phones, side-by-side on wide screens */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-5">
        {/* ROW A — Standard wallet (Thief + key + coins flowing out -> cracked strongbox) */}
        <section
          aria-label="Standard wallet comparison"
          className="flex flex-col justify-between rounded-3xl border border-[#0E1B33]/12 bg-white/75 p-4 shadow-[0_2px_10px_rgba(14,27,51,0.04)] sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#0E1B33]">Standard wallet</h2>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#0E1B33]/70">
              ${oldNum.toLocaleString('en-US')} left
            </span>
          </div>

          <div className="relative my-5 flex items-center justify-center gap-2 sm:gap-4">
            {/* Thief bust + key */}
            <div className="relative flex shrink-0 flex-col items-center">
              <ThiefIllustration className="h-auto w-[78px] sm:w-[92px]" />
              <span className="mt-1 font-mono text-[10px] font-bold text-[#A92A1D]">
                Thief · ${thiefNum.toLocaleString('en-US')}
              </span>
            </div>

            {/* Key + coins flowing between thief and strongbox */}
            <div className="relative flex w-[68px] shrink-0 flex-col items-center justify-center gap-2 sm:w-[82px]">
              <motion.div
                animate={
                  prefersReducedMotion
                    ? undefined
                    : step >= 1
                      ? { x: 10, rotate: -8 }
                      : { x: 0, rotate: 0 }
                }
                transition={{ type: 'spring', stiffness: 180, damping: 16 }}
              >
                <KeyIllustration size={48} />
              </motion.div>
              <div className="relative flex h-8 w-full items-center justify-center">
                <motion.div
                  aria-hidden="true"
                  className="flex items-center -space-x-2"
                  initial={{ x: 12, opacity: 0.45 }}
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : step >= 1
                        ? { x: -24, opacity: 1 }
                        : { x: 12, opacity: 0.45 }
                  }
                  transition={{ type: 'spring', stiffness: 160, damping: 18 }}
                >
                  <CoinIllustration size={26} spin={!prefersReducedMotion && step >= 1 && isActive} />
                  <CoinIllustration size={22} />
                </motion.div>
              </div>
            </div>

            {/* Strongbox */}
            <div className="relative flex shrink-0 flex-col items-center">
              <StrongboxIllustration
                cracked={step >= 1}
                className="h-auto w-[104px] sm:w-[122px]"
              />
              <span className="mt-1 text-[10px] font-semibold text-[#0E1B33]/65">Single key</span>
            </div>
          </div>

          <p className="text-center text-xs font-medium">
            {step >= 1 ? (
              <span className="font-semibold text-[#C93829]">Drained in one block — no undo</span>
            ) : (
              <span className="text-[#0E1B33]/60">No holding lane or rescue key</span>
            )}
          </p>
        </section>

        {/* ROW B — PullCord vault (Vault + PullCord top-right + Holding tube + Safe Haven shield) */}
        <section
          aria-label="PullCord vault comparison"
          className="flex flex-col justify-between rounded-3xl border-2 border-[#0E1B33]/18 bg-white p-4 shadow-[0_4px_14px_rgba(14,27,51,0.06)] sm:p-5"
        >
          {/* Labels live strictly in HTML above the scene — never covered by the cord */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm font-bold text-[#0E1B33]">PullCord vault</h2>
              {initialFastSpendProof.explorerUrl ? (
                <a
                  href={initialFastSpendProof.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#0E1B33]/25 bg-[#EEF3F8] px-2 py-0.5 text-[10px] font-semibold text-[#0E1B33] hover:bg-[#DCE5F0]"
                  title="View settled $15 fast-lane spend on Stellar Expert"
                >
                  <Coffee className="h-3 w-3 text-[#10B5A0]" aria-hidden="true" />
                  <span className="font-mono tabular-nums">${initialFastSpendProof.amountFormatted ?? '15'}</span>
                  <span>fast</span>
                  <ExternalLink className="h-2.5 w-2.5 opacity-65" aria-hidden="true" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#0E1B33]/25 bg-[#EEF3F8] px-2 py-0.5 text-[10px] font-semibold text-[#0E1B33]">
                  <Coffee className="h-3 w-3 text-[#10B5A0]" aria-hidden="true" />
                  <span className="font-mono tabular-nums">${initialFastSpendProof.amountFormatted ?? '15'}</span>
                </span>
              )}
            </div>

            <div className="flex min-h-[22px] items-center gap-1.5">
              {step === 1 && (
                <span className="whitespace-nowrap rounded-full bg-[#0E1B33] px-2.5 py-0.5 text-[10px] font-bold text-white">
                  Bypass blocked
                </span>
              )}
              {step >= 3 && (
                <span className="whitespace-nowrap rounded-full bg-[#FF5A47] px-2.5 py-0.5 text-[10px] font-bold text-white">
                  HotKeyRevoked
                </span>
              )}
              {step === 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#0E1B33]/70">
                  ${vaultNum.toLocaleString('en-US')} inside
                </span>
              )}
              {step === 2 && sweptFormatted && (
                <span className="whitespace-nowrap rounded-full bg-[#10B5A0] px-2.5 py-0.5 text-[10px] font-bold text-white">
                  Swept ${Number(sweptFormatted).toLocaleString('en-US')}
                </span>
              )}
            </div>
          </div>

          {/* Dedicated status/countdown strip above the holding tube — zero collision with assets */}
          <div className="mt-3 flex min-h-[50px] items-center justify-center gap-3">
            {step === 1 && (
              <HoldingCountdownBadge remainingSecs={countdown} totalSecs={delaySecs} />
            )}
            {step >= 3 && (
              <motion.div
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-2 rounded-full border border-[#FF5A47]/40 bg-[#FFF0EE] px-3 py-1 text-[11px] font-semibold text-[#C93829]"
              >
                <KeyIllustration snapped size={36} />
                <span>Stolen key bounced off</span>
              </motion.div>
            )}
          </div>

          {/* Front-view Vault + braided PullCord + Holding Tube + Safe Haven Shield */}
          <div className="my-2 flex flex-wrap items-center justify-center gap-2 sm:flex-nowrap sm:gap-3">
            {/* Vault + attached top-right cord in a dedicated side rail */}
            <div className="flex shrink-0 items-start">
              <div className="flex flex-col items-center">
                <VaultIllustration
                  status={lampStatus}
                  dialAngle={dialAngle}
                  className="h-auto w-[108px] sm:w-[124px]"
                />
                <span className="mt-1 font-mono text-[10px] font-semibold text-[#0E1B33]/70">
                  {frozen ? 'Frozen' : 'Vault'} · ${vaultNum.toLocaleString('en-US')}
                </span>
              </div>
              <div className="-ml-1 shrink-0 pt-0.5">
                <DraggablePullCord
                  draggable={step === 1}
                  pulled={step >= 2}
                  pending={busy && step === 1}
                  disabled={step !== 1 || busy}
                  threshold={42}
                  height={128}
                  onPull={onStepTwo}
                  label="Pull emergency cord to cancel transfer and sweep funds"
                />
              </div>
            </div>

            {/* Holding tube with moving coins clipped inside */}
            <div className="flex min-w-[130px] max-w-[190px] flex-1 flex-col items-center">
              <HoldingTubeIllustration
                tone={step === 1 ? 'amber' : step >= 2 ? 'teal' : 'slate'}
                className="h-auto w-full"
              >
                <motion.g
                  initial={{ x: -120, opacity: 0.35 }}
                  animate={
                    step === 1
                      ? { x: 0, opacity: 1 }
                      : step >= 2
                        ? { x: 165, opacity: 0 }
                        : { x: -120, opacity: 0.35 }
                  }
                  transition={{ type: 'spring', stiffness: 150, damping: 18 }}
                >
                  <g transform="translate(132 16)">
                    <CoinIllustration size={48} spin={!prefersReducedMotion && step === 1 && isActive} />
                  </g>
                  <g transform="translate(178 18)">
                    <CoinIllustration size={44} />
                  </g>
                </motion.g>
              </HoldingTubeIllustration>
              <span className="mt-1 text-[10px] font-medium text-[#0E1B33]/60">Holding lane</span>
            </div>

            {/* Symmetrical Safe Haven Shield */}
            <div className="flex shrink-0 flex-col items-center">
              <SafeHavenIllustration
                variant={step >= 2 ? 'check' : 'lock'}
                muted={step < 2}
                arrived={step >= 2 && !prefersReducedMotion && isActive}
                className="h-auto w-[84px] sm:w-[100px]"
              />
              <span className="mt-1 font-mono text-[10px] font-bold text-[#0A5E53]">
                Shield · ${safeNum.toLocaleString('en-US')}
              </span>
            </div>
          </div>

          <p className="mt-2 text-center text-xs font-medium">
            {step === 0 && (
              <span className="text-[#0E1B33]/60">Ready — large outflows pause for {delaySecs}s</span>
            )}
            {step === 1 && (
              <span className="font-semibold text-[#B87308]">
                Queued in holding lane — drag the coral cord down to cancel
              </span>
            )}
            {step === 2 && (
              <span className="font-semibold text-[#0A7C6E]">
                Cancelled, hot key revoked, funds swept to Safe Haven
              </span>
            )}
            {step >= 3 && (
              <span className="font-semibold text-[#0A7C6E]">
                Stolen key bounced off locked vault (HotKeyRevoked)
              </span>
            )}
          </p>
        </section>
      </div>

      {/* Actions + balance chips */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-center gap-3">
          {busy && <DemoProgress label={busyLabel ?? 'Working on Testnet…'} stage={setupStage} />}
          {step === 0 && !busy && (
            <button
              type="button"
              onClick={onStepOne}
              disabled={busy || checking}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-5 py-2.5 text-center text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/40 disabled:opacity-60 sm:w-auto sm:px-6"
            >
              {checking ? 'Checking Testnet…' : '1. Hand the thief the key ($4,500)'}
            </button>
          )}
          {step === 1 && !busy && (
            <button
              type="button"
              onClick={onStepTwo}
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-5 py-2.5 text-center text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/40 disabled:opacity-60 sm:w-auto sm:px-6"
            >
              Pull the cord
            </button>
          )}
          {step === 2 && !busy && (
            <button
              type="button"
              onClick={onStepThree}
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] px-5 py-2.5 text-center text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B4B7A]/40 disabled:opacity-60 sm:w-auto sm:px-6"
            >
              3. Try the stolen key again ($5)
            </button>
          )}
          {step >= 3 && !busy && (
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

        {/* Small Reset link below the stage on phones */}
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

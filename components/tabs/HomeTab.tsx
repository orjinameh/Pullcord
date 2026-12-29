'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import {
  CoinIllustration,
  KeyIllustration,
  PullCordIllustration,
  SafeHavenIllustration,
  ThiefIllustration,
  VaultIllustration,
  type VaultLampStatus,
} from '@/components/illustrations';

interface HomeTabProps {
  isActive: boolean;
  onProtect: () => void;
  onWatchDemo: () => void;
}

type StoryPhase = 0 | 1 | 2 | 3 | 4;
type LaneId = 'fast' | 'hold' | 'cord';

const LANES: Array<{
  id: LaneId;
  title: string;
  tag: string;
  accent: string;
  detail: string;
}> = [
  {
    id: 'fast',
    title: 'Fast lane',
    tag: '$15 passes instantly',
    accent: 'bg-[#10B5A0]',
    detail: 'Small spends settle right away, with a limit per payment and a total per day, so many small ones cannot drain the vault.',
  },
  {
    id: 'hold',
    title: 'Holding lane',
    tag: 'Big transfers wait 60s',
    accent: 'bg-[#F5A524]',
    detail: 'Large outflows pause in plain sight so a thief cannot empty the vault in one block.',
  },
  {
    id: 'cord',
    title: 'Emergency cord',
    tag: 'Post-quantum rescue',
    accent: 'bg-[#FF5A47]',
    detail: 'An ML-DSA-65 signed pull cancels queued transfers, freezes the hot key, and sweeps funds to safety.',
  },
];

export function HomeTab({ isActive, onProtect, onWatchDemo }: HomeTabProps) {
  const prefersReducedMotion = useReducedMotionSafe();
  const [phase, setPhase] = useState<StoryPhase>(0);
  const [selectedLane, setSelectedLane] = useState<LaneId>('hold');

  useEffect(() => {
    if (prefersReducedMotion || !isActive) return;

    let cancelled = false;
    const timers: number[] = [];

    // Calm ~9s loop: idle -> thief offers key -> cord pulled -> lamp coral + key bounces off -> idle
    const runCycle = () => {
      if (cancelled) return;
      setPhase(0);
      timers.push(window.setTimeout(() => setPhase(1), 1100));
      timers.push(window.setTimeout(() => setPhase(2), 2800));
      timers.push(window.setTimeout(() => setPhase(3), 4300));
      timers.push(window.setTimeout(() => setPhase(4), 6300));
      timers.push(window.setTimeout(() => runCycle(), 9200));
    };

    runCycle();
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [prefersReducedMotion, isActive]);

  const displayPhase: StoryPhase = prefersReducedMotion ? 0 : phase;
  const thiefOffers = displayPhase === 1 || displayPhase === 2;
  const cordPulled = displayPhase >= 3;
  const keyBounced = displayPhase >= 3;
  const lampStatus: VaultLampStatus = cordPulled
    ? 'frozen'
    : thiefOffers
      ? 'holding'
      : 'protected';
  const dialAngle = cordPulled ? 120 : thiefOffers ? 45 : 0;

  return (
    <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-5 pb-8 sm:gap-7 sm:px-6 sm:pt-6 lg:my-auto lg:gap-8">
      <div className="relative z-10 grid grid-cols-1 items-center gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-10 lg:gap-y-0">
        <div className="order-1 flex max-w-lg flex-col items-center justify-self-center text-center lg:col-start-1 lg:row-start-1 lg:items-start lg:self-end lg:justify-self-start lg:text-left">
          <h1 className="font-display text-balance text-3xl font-extrabold leading-[1.06] tracking-tight text-[#0E1B33] sm:text-5xl lg:text-[56px]">
            Undo button for stolen wallets.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[#0E1B33]/75 sm:text-base">
            Small spends go straight through. Big transfers pause in a holding lane so a post-quantum emergency cord can stop them and sweep funds to safety.
          </p>
        </div>

        <div className="order-3 flex w-full flex-wrap items-center justify-center gap-3 sm:w-auto sm:justify-self-center lg:col-start-1 lg:row-start-2 lg:mt-6 lg:justify-start lg:self-start lg:justify-self-start">
          <button
            type="button"
            onClick={onProtect}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-5 py-2.5 text-sm font-bold text-white shadow-[0_4px_0_rgba(14,27,51,0.4)] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_rgba(14,27,51,0.4)] active:translate-y-0.5 active:shadow-[0_2px_0_rgba(14,27,51,0.4)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B4B7A]/35 sm:flex-none"
          >
            <ShieldCheck className="h-4 w-4 text-[#52D9C7]" aria-hidden="true" />
            Protect my funds
          </button>
          <button
            type="button"
            onClick={onWatchDemo}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-5 py-2.5 text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/40 sm:flex-none"
          >
            Watch the demo
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Front-view vector hero composition: Thief + key on left, Vault center, braided PullCord top-right, floating coins */}
        <div
          role="img"
          aria-label="Illustration of a masked burglar offering a stolen key to a round-door PullCord vault while the coral braided emergency cord pulls down, turns the status lamp coral, and bounces the key away."
          className={[
            'order-2 relative mx-auto flex w-full max-w-[460px] items-center justify-center px-2 py-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-w-[500px] lg:py-0',
            !isActive ? 'tab-paused' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div className="relative flex w-full items-end justify-center gap-2 rounded-3xl border border-[#0E1B33]/10 bg-white/45 px-4 pb-5 pt-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-[2px] sm:gap-4 sm:px-6 sm:pb-6 sm:pt-8">
            {/* Subtle soft ambient ground line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 bottom-4 h-3 rounded-full bg-[#0E1B33]/[0.06]"
            />

            {/* Floating coins accent */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute left-[34%] top-4 z-10 hidden sm:block"
              animate={
                prefersReducedMotion
                  ? { y: 0, opacity: 1 }
                  : thiefOffers
                    ? { x: 18, y: -4, opacity: 1 }
                    : cordPulled
                      ? { x: 4, y: -10, opacity: 0.45 }
                      : { x: 0, y: 0, opacity: 0.9 }
              }
              transition={{ type: 'spring', stiffness: 180, damping: 18 }}
            >
              <CoinIllustration size={30} spin={!prefersReducedMotion && isActive} />
            </motion.div>

            {/* Left: Thief bust offering key */}
            <motion.div
              className="relative z-10 flex shrink-0 flex-col items-center"
              animate={
                prefersReducedMotion
                  ? { x: 0 }
                  : thiefOffers
                    ? { x: 10 }
                    : keyBounced
                      ? { x: -8 }
                      : { x: 0 }
              }
              transition={{ type: 'spring', stiffness: 150, damping: 18 }}
            >
              <div className={!prefersReducedMotion && isActive ? 'anim-bob-slow' : ''}>
                <ThiefIllustration className="h-auto w-[92px] sm:w-[118px]" />
              </div>

              {/* Key held toward the vault, snapping & bouncing off when cord pulls */}
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute -right-7 top-[46%] z-20 sm:-right-9"
                animate={
                  prefersReducedMotion
                    ? { x: 0, rotate: 0, opacity: 1 }
                    : thiefOffers
                      ? { x: 14, y: -2, rotate: -6, opacity: 1 }
                      : keyBounced
                        ? { x: -16, y: 14, rotate: -28, opacity: 0.95 }
                        : { x: 0, y: 0, rotate: 0, opacity: 1 }
                }
                transition={{ type: 'spring', stiffness: 190, damping: 15 }}
              >
                <KeyIllustration snapped={keyBounced} size={52} className="w-[46px] sm:w-[58px]" />
              </motion.div>
            </motion.div>

            {/* Center: Round-door Vault + subtle coins tucked beneath */}
            <div className="relative z-10 flex shrink-0 flex-col items-center">
              <VaultIllustration
                status={lampStatus}
                dialAngle={dialAngle}
                className="h-auto w-[142px] sm:w-[178px]"
              />
              {/* Two crisp coins beside base */}
              <div className="pointer-events-none absolute -left-3 bottom-1 flex -space-x-2">
                <CoinIllustration size={26} />
                <CoinIllustration size={22} />
              </div>
            </div>

            {/* Right: Braided PullCord hanging from top-right bracket with full whitespace */}
            <div className="relative z-20 flex shrink-0 flex-col items-center self-start pt-1">
              <PullCordIllustration
                pulled={cordPulled}
                idleSway={!prefersReducedMotion && isActive}
                className="h-[138px] w-auto sm:h-[172px]"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
        {LANES.map((lane) => {
          const active = selectedLane === lane.id;
          return (
            <motion.button
              key={lane.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedLane(lane.id)}
              onMouseEnter={() => setSelectedLane(lane.id)}
              animate={prefersReducedMotion ? undefined : { y: active ? -4 : 0 }}
              transition={{ type: 'spring', stiffness: 280, damping: 22 }}
              className={`flex flex-col items-start rounded-2xl border-2 border-[#0E1B33] p-3.5 text-left transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B4B7A]/35 ${
                active
                  ? 'bg-white shadow-[0_6px_0_#0E1B33]'
                  : 'bg-white/75 shadow-[0_3px_0_#0E1B33]'
              }`}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className={`h-3 w-3 shrink-0 rounded-full border-2 border-[#0E1B33] ${lane.accent}`} />
                  <span className="font-display text-base font-bold text-[#0E1B33]">
                    {lane.title}
                  </span>
                </span>
                {lane.id === 'cord' && <SafeHavenIllustration size={22} />}
              </span>
              <span className="mt-1.5 block text-xs leading-snug text-[#0E1B33]/75">
                {active ? lane.detail : lane.tag}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

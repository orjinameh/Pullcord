'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { IsoBlock, IsoStage, Coin3D, Key3D, Cord3D, Lock3D, Shield3D } from '@/components/three-d';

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
    detail: 'Small everyday spends settle right away within your configured cap.',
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

    const runCycle = () => {
      if (cancelled) return;
      setPhase(0);
      timers.push(window.setTimeout(() => setPhase(1), 1100));
      timers.push(window.setTimeout(() => setPhase(2), 2700));
      timers.push(window.setTimeout(() => setPhase(3), 4300));
      timers.push(window.setTimeout(() => setPhase(4), 6000));
      timers.push(window.setTimeout(() => runCycle(), 9200));
    };

    runCycle();
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [prefersReducedMotion, isActive]);

  const displayPhase: StoryPhase = prefersReducedMotion ? 4 : phase;
  const cordDropped = displayPhase >= 3;
  const vaultClosed = displayPhase >= 3;
  const coinsSlipping = displayPhase === 2;
  const thiefActive = displayPhase >= 1 && displayPhase <= 2;

  return (
    <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pt-5 pb-8 sm:gap-6 sm:px-6 sm:pt-6 lg:my-auto lg:gap-7">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="anim-bob-slow absolute left-[3%] top-[10%] h-5 w-5 rotate-12 rounded-md border-2 border-[#0E1B33]/30 bg-[#52D9C7]/55"
          style={{ animationDelay: '0s' }}
        />
        <div
          className="anim-bob absolute right-[5%] top-[8%] h-4 w-4 -rotate-12 rounded-full border-2 border-[#0E1B33]/30 bg-[#FFCC66]/70"
          style={{ animationDelay: '1.4s' }}
        />
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          className="anim-bob-slow absolute bottom-[28%] left-[4%] hidden opacity-55 lg:block"
          style={{ animationDelay: '2.1s' }}
        >
          <polygon
            points="12,2 22,20 2,20"
            fill="#FF8C7E"
            stroke="#0E1B33"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <div
          className="anim-bob absolute right-[3%] top-[44%] hidden opacity-70 lg:block"
          style={{ animationDelay: '1.8s' }}
        >
          <Coin3D size={22} hue="amber" spin={false} />
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-1 items-center gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-x-10 lg:gap-y-0">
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

        <div className="order-2 relative flex w-full items-center justify-center py-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:py-0">
          <IsoStage
            isActive={isActive}
            maxTilt={6}
            designWidth={340}
            designHeight={268}
            maxScale={1.08}
            label="Animated isometric PullCord vault where a hooded block thief slides a stolen key toward the glass door, the coral emergency cord drops, the vault slams shut, and escaping coins snap back inside."
          >
            <div className="relative flex h-[268px] w-[340px] items-end justify-center pb-8">
              <div
                aria-hidden="true"
                className="absolute bottom-2 left-1/2 h-12 w-[276px] rounded-[24px] border-2 border-[#0E1B33] bg-[#DCE5F0]"
                style={{
                  transform: 'translateX(-50%) rotateX(62deg)',
                  boxShadow: '0 8px 0 #8599B3',
                }}
              />

              <motion.div
                className="relative z-20 -mr-3 flex flex-col items-center pb-2"
                animate={
                  thiefActive
                    ? { x: 18, y: -4 }
                    : displayPhase >= 3
                      ? { x: -10, y: 0 }
                      : { x: 0, y: 0 }
                }
                transition={{ type: 'spring', stiffness: 160, damping: 16 }}
              >
                <IsoBlock width={42} height={38} depth={12} hue="ink" radius={11} showShadow={false}>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#FF8C7E]" />
                    <span className="h-2 w-2 rounded-full bg-[#FF8C7E]" />
                  </div>
                </IsoBlock>
                <IsoBlock width={48} height={50} depth={14} hue="ink" radius={11} className="-mt-1" />
                <motion.div
                  className="pointer-events-none absolute -right-10 top-10 z-30"
                  animate={
                    thiefActive
                      ? { x: 18, rotate: -6 }
                      : displayPhase >= 3
                        ? { x: -6, rotate: 24, y: 10 }
                        : { x: 0, rotate: 0 }
                  }
                  transition={{ type: 'spring', stiffness: 180, damping: 15 }}
                >
                  <Key3D size={50} hue="coral" snapped={displayPhase >= 3} />
                </motion.div>
              </motion.div>

              <div className="relative z-10 flex flex-col items-center">
                <div className="absolute -right-6 -top-12 z-30">
                  <Cord3D length={54} pulled={cordDropped} draggable={false} label="Decorative emergency cord" />
                </div>

                <div className={vaultClosed ? '' : 'anim-bob-slow'}>
                  <IsoBlock
                    width={162}
                    height={148}
                    depth={26}
                    hue={vaultClosed ? 'teal' : 'vault'}
                    radius={18}
                  >
                    <div
                      className="relative flex h-[112px] w-[124px] items-center justify-center overflow-hidden rounded-2xl border-2 border-[#0E1B33]"
                      style={{
                        background:
                          'linear-gradient(145deg, rgba(255,255,255,0.45) 0%, rgba(238,243,248,0.85) 100%)',
                        boxShadow: 'inset 0 6px 14px rgba(14,27,51,0.18)',
                      }}
                    >
                      <motion.div
                        className="flex items-center justify-center gap-1"
                        animate={
                          coinsSlipping
                            ? { x: -24, y: 6, rotate: -8 }
                            : { x: 0, y: 0, rotate: 0 }
                        }
                        transition={{ type: 'spring', stiffness: 260, damping: 17 }}
                      >
                        <Coin3D size={36} hue="amber" spin={false} />
                        <Coin3D size={32} hue="amber" spin={false} />
                      </motion.div>

                      <motion.div
                        aria-hidden="true"
                        className="absolute inset-0 flex items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A]"
                        animate={vaultClosed ? { y: '0%', opacity: 1 } : { y: '-102%', opacity: 0.96 }}
                        transition={{ type: 'spring', stiffness: 310, damping: 24 }}
                      >
                        <Lock3D size={48} hue="amber" locked={vaultClosed} />
                      </motion.div>
                    </div>
                  </IsoBlock>
                </div>
              </div>

              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute left-[84px] top-[92px] z-30"
                animate={
                  coinsSlipping
                    ? { x: -46, y: -12, scale: 1, opacity: 1 }
                    : { x: 18, y: 0, scale: 0.65, opacity: 0 }
                }
                transition={{ type: 'spring', stiffness: 260, damping: 16 }}
              >
                <Coin3D size={28} hue="amber" spin={false} />
              </motion.div>
            </div>
          </IsoStage>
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
              animate={prefersReducedMotion ? undefined : { y: active ? -5 : 0 }}
              transition={{ type: 'spring', stiffness: 280, damping: 22 }}
              className={`flex flex-col items-start rounded-2xl border-2 border-[#0E1B33] p-3.5 text-left transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B4B7A]/35 ${
                active
                  ? 'bg-white shadow-[0_7px_0_#0E1B33]'
                  : 'bg-white/75 shadow-[0_3px_0_#0E1B33]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`h-3 w-3 shrink-0 rounded-full border-2 border-[#0E1B33] ${lane.accent}`} />
                  <span className="font-display text-base font-bold text-[#0E1B33]">
                    {lane.title}
                  </span>
                </div>
                {lane.id === 'cord' && <Shield3D size={22} hue="coral" />}
              </div>
              <p className="mt-1.5 text-xs leading-snug text-[#0E1B33]/75">
                {active ? lane.detail : lane.tag}
              </p>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

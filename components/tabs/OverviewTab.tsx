'use client';

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { IsoBlock, IsoStage, Coin3D, Key3D, Cord3D, Lock3D } from '@/components/three-d';

interface OverviewTabProps {
  isActive: boolean;
  onTryIt: () => void;
}

type StoryPhase = 0 | 1 | 2 | 3 | 4;

export function OverviewTab({ isActive, onTryIt }: OverviewTabProps) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<StoryPhase>(prefersReducedMotion ? 4 : 0);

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
      timers.push(window.setTimeout(() => runCycle(), 9000));
    };

    runCycle();
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [prefersReducedMotion, isActive]);

  const cordDropped = phase >= 3;
  const vaultClosed = phase >= 3;
  const coinsSlipping = phase === 2;
  const thiefActive = phase >= 1 && phase <= 2;

  return (
    <div className="relative mx-auto my-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 py-6 sm:gap-8 sm:px-6 lg:flex-row lg:justify-between lg:gap-10 lg:py-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="anim-bob-slow absolute left-[5%] top-[14%] h-5 w-5 rotate-12 rounded-md border-2 border-[#0E1B33]/35 bg-[#52D9C7]/55"
          style={{ animationDelay: '0s' }}
        />
        <div
          className="anim-bob absolute right-[8%] top-[12%] h-4 w-4 -rotate-12 rounded-full border-2 border-[#0E1B33]/35 bg-[#FFCC66]/70"
          style={{ animationDelay: '1.4s' }}
        />
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          className="anim-bob-slow absolute bottom-[14%] left-[8%] opacity-60"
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
          className="anim-bob absolute bottom-[12%] right-[6%] h-6 w-6 rotate-[22deg] rounded-lg border-2 border-[#0E1B33]/30 bg-[#6E82BC]/50"
          style={{ animationDelay: '0.8s' }}
        />
        <div
          className="anim-bob-slow absolute right-[4%] top-[44%] hidden opacity-75 lg:block"
          style={{ animationDelay: '1.9s' }}
        >
          <Coin3D size={22} hue="amber" spin={false} />
        </div>
      </div>

      <div className="relative z-10 flex max-w-lg flex-col items-center text-center lg:items-start lg:text-left">
        <h1 className="font-display text-balance text-4xl font-extrabold leading-[1.05] tracking-tight text-[#0E1B33] sm:text-5xl lg:text-[56px]">
          Undo button for stolen wallets.
        </h1>
        <p className="mt-3.5 max-w-md text-sm leading-relaxed text-[#0E1B33]/75 sm:mt-4 sm:text-base lg:text-lg">
          Small spends go straight through. Big transfers pause in a holding lane so a post-quantum emergency cord can stop them and sweep funds to safety.
        </p>

        <button
          type="button"
          onClick={onTryIt}
          className="mt-5 inline-flex items-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-6 py-2.5 text-sm font-bold text-white shadow-[0_5px_0_#0E1B33] transition-all hover:-translate-y-0.5 hover:shadow-[0_7px_0_#0E1B33] active:translate-y-0.5 active:shadow-[0_2px_0_#0E1B33] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/40 sm:mt-6 sm:py-3"
        >
          Try it
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="relative z-10 flex w-full flex-1 items-center justify-center pt-6 lg:pt-0">
        <IsoStage
          isActive={isActive}
          maxTilt={6}
          label="Animated isometric PullCord vault where a block thief slides a stolen key toward the glass door, the coral emergency cord drops, the vault slams shut, and escaping coins snap back inside."
          className="h-[230px] w-full sm:h-[260px] lg:h-[360px]"
        >
          <div className="relative flex scale-[0.72] items-end justify-center sm:scale-[0.84] lg:scale-105">
            <div
              aria-hidden="true"
              className="absolute -bottom-5 left-1/2 h-14 w-[360px] -translate-x-1/2 rounded-[26px] border-2 border-[#0E1B33] bg-[#DCE5F0]"
              style={{
                transform: 'translateX(-50%) rotateX(62deg)',
                boxShadow: '0 10px 0 #8599B3',
              }}
            />

            <motion.div
              className="relative z-20 -mr-4 flex flex-col items-center pb-2"
              animate={
                thiefActive
                  ? { x: 24, y: -4 }
                  : phase >= 3
                    ? { x: -16, y: 0 }
                    : { x: 0, y: 0 }
              }
              transition={{ type: 'spring', stiffness: 160, damping: 16 }}
            >
              <IsoBlock width={44} height={40} depth={14} hue="ink" radius={12} showShadow={false}>
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FF8C7E]" />
                  <span className="h-2 w-2 rounded-full bg-[#FF8C7E]" />
                </div>
              </IsoBlock>
              <IsoBlock width={52} height={54} depth={16} hue="ink" radius={12} className="-mt-1" />
              <motion.div
                className="pointer-events-none absolute -right-11 top-11 z-30"
                animate={
                  thiefActive
                    ? { x: 22, rotate: -6 }
                    : phase >= 3
                      ? { x: -8, rotate: 24, y: 10 }
                      : { x: 0, rotate: 0 }
                }
                transition={{ type: 'spring', stiffness: 180, damping: 15 }}
              >
                <Key3D size={58} hue="coral" snapped={phase >= 3} />
              </motion.div>
            </motion.div>

            <div className="relative z-10 flex flex-col items-center">
              <div className="absolute -right-7 -top-14 z-30">
                <Cord3D length={64} pulled={cordDropped} draggable={false} label="Decorative emergency cord" />
              </div>

              <div className={vaultClosed ? '' : 'anim-bob-slow'}>
                <IsoBlock
                  width={176}
                  height={166}
                  depth={32}
                  hue={vaultClosed ? 'teal' : 'vault'}
                  radius={20}
                >
                  <div
                    className="relative flex h-[126px] w-[134px] items-center justify-center overflow-hidden rounded-2xl border-2 border-[#0E1B33]"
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
                      <Lock3D size={50} hue="amber" locked={vaultClosed} />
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
              <Coin3D size={30} hue="amber" spin={false} />
            </motion.div>
          </div>
        </IsoStage>
      </div>
    </div>
  );
}

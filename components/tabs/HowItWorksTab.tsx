'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { IsoBlock, IsoStage, Coin3D, Cord3D, Shield3D } from '@/components/three-d';

interface HowItWorksTabProps {
  isActive: boolean;
}

type LaneId = 'fast' | 'hold' | 'cord';

const LANES: Array<{
  id: LaneId;
  name: string;
  tag: string;
  hue: 'teal' | 'amber' | 'coral';
  sentence: string;
}> = [
  {
    id: 'fast',
    name: 'Fast lane',
    tag: 'Small spends',
    hue: 'teal',
    sentence: 'Everyday payments like a $15 coffee settle instantly inside your daily cap.',
  },
  {
    id: 'hold',
    name: 'Holding lane',
    tag: 'Large transfers',
    hue: 'amber',
    sentence: 'Anything over the cap waits 60 seconds in plain sight before leaving the vault.',
  },
  {
    id: 'cord',
    name: 'Emergency cord',
    tag: 'ML-DSA-65 rescue',
    hue: 'coral',
    sentence: 'A post-quantum signature cancels queued transfers, revokes the hot key, and sweeps funds to safety.',
  },
];

export function HowItWorksTab({ isActive }: HowItWorksTabProps) {
  const [selected, setSelected] = useState<LaneId>('hold');
  const activeLane = LANES.find((l) => l.id === selected) ?? LANES[1];

  return (
    <div className="mx-auto my-auto flex w-full max-w-5xl flex-col items-center gap-5 px-4 py-6 sm:gap-7 sm:px-6">
      <div className="text-center">
        <h2 className="font-display text-balance text-3xl font-extrabold tracking-tight text-[#0E1B33] sm:text-5xl">
          Three lanes, one cord.
        </h2>
        <p className="mt-2 min-h-[28px] text-sm font-medium text-[#0E1B33]/75 sm:text-base">
          {activeLane.sentence}
        </p>
      </div>

      <IsoStage
        isActive={isActive}
        maxTilt={5}
        label="Interactive three-lane isometric diagram showing the fast lane for small spends, the holding lane where large transfers queue, and the emergency cord lane where a post-quantum seal stamps down."
        className="w-full"
      >
        <div className="flex w-full max-w-3xl flex-col gap-3.5 sm:gap-4">
          {LANES.map((lane) => {
            const isLifted = selected === lane.id;
            return (
              <motion.div
                key={lane.id}
                role="button"
                tabIndex={0}
                aria-pressed={isLifted}
                onClick={() => setSelected(lane.id)}
                onMouseEnter={() => setSelected(lane.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelected(lane.id);
                  }
                }}
                animate={{
                  y: isLifted ? -6 : 0,
                  scale: isLifted ? 1.02 : 0.99,
                }}
                transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                className={`relative flex cursor-pointer items-center justify-between gap-4 rounded-2xl border-2 border-[#0E1B33] px-4 py-3.5 transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B4B7A]/35 sm:px-6 sm:py-4 ${
                  isLifted
                    ? 'bg-white shadow-[0_8px_0_#0E1B33]'
                    : 'bg-white/75 shadow-[0_3px_0_#0E1B33]'
                }`}
              >
                <div className="flex w-36 shrink-0 flex-col sm:w-44">
                  <span className="font-display text-base font-bold text-[#0E1B33] sm:text-lg">
                    {lane.name}
                  </span>
                  <span className="text-xs text-[#0E1B33]/60">{lane.tag}</span>
                </div>

                <div className="relative flex h-14 flex-1 items-center overflow-hidden rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-35"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(90deg, transparent 0px, transparent 22px, rgba(14,27,51,0.12) 22px, rgba(14,27,51,0.12) 26px)',
                    }}
                  />

                  {lane.id === 'fast' && (
                    <>
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className="absolute left-2"
                          style={{ animation: `laneFlowRight 6s linear ${i * 2}s infinite` }}
                        >
                          <Coin3D size={28} hue="teal" spin={false} />
                        </div>
                      ))}
                      <div className="relative z-10 ml-auto">
                        <Shield3D size={32} hue="teal" checked />
                      </div>
                    </>
                  )}

                  {lane.id === 'hold' && (
                    <>
                      <div className="relative z-10 flex items-center gap-2">
                        <Coin3D size={34} hue="amber" spin={false} />
                        <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#0E1B33] bg-[#FFCC66] font-mono text-[10px] font-bold text-[#0E1B33]">
                          60s
                        </div>
                      </div>
                      <div className="relative z-10 ml-auto">
                        <IsoBlock width={58} height={28} depth={10} hue="amber" radius={8} showShadow={false}>
                          <span className="text-[10px] font-bold text-[#0E1B33]">Wait</span>
                        </IsoBlock>
                      </div>
                    </>
                  )}

                  {lane.id === 'cord' && (
                    <div className="relative z-10 flex w-full items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div
                          className="rounded-lg border-2 border-[#0E1B33] bg-[#FF5A47] px-2.5 py-1 text-[10px] font-bold text-white shadow-[0_2px_0_#0E1B33]"
                          style={{ animation: 'sealStamp 6s ease-in-out infinite' }}
                        >
                          PQ SEAL
                        </div>
                        <span className="hidden font-mono text-[11px] font-semibold text-[#0E1B33]/75 sm:inline">
                          Cancel &amp; sweep
                        </span>
                      </div>
                      <div className="-my-6 scale-[0.55]">
                        <Cord3D length={32} draggable={false} label="Emergency cord icon" />
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </IsoStage>
    </div>
  );
}

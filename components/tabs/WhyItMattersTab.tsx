'use client';

import React from 'react';
import { IsoBlock, IsoStage, Coin3D, Key3D, Shield3D, Lock3D } from '@/components/three-d';

interface WhyItMattersTabProps {
  isActive: boolean;
}

export function WhyItMattersTab({ isActive }: WhyItMattersTabProps) {
  return (
    <div className="mx-auto my-auto flex w-full max-w-5xl flex-col items-center gap-6 px-4 py-6 sm:gap-8 sm:px-6">
      <div className="text-center">
        <h2 className="font-display text-balance text-3xl font-extrabold tracking-tight text-[#0E1B33] sm:text-5xl">
          Keys get stolen. Money shouldn&apos;t go with them.
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-[#0E1B33]/72 sm:text-base">
          One leaked seed phrase empties a classic account in seconds. PullCord turns every large outflow into a window you can interrupt.
        </p>
      </div>

      <IsoStage
        isActive={isActive}
        maxTilt={5}
        label="Before and after comparison showing a standard wallet leaking coins versus a PullCord vault keeping them safe inside."
        className="w-full"
      >
        <div className="flex scale-[0.82] items-end justify-center gap-8 sm:scale-100 sm:gap-16">
          <div className="relative flex flex-col items-center">
            <span className="mb-3 text-xs font-semibold text-[#C93829]">Standard wallet</span>
            <div className="relative">
              <IsoBlock width={126} height={102} depth={22} hue="slate" radius={16}>
                <div className="flex flex-col items-center gap-1">
                  <Lock3D size={36} hue="coral" locked={false} />
                  <span className="text-[11px] font-bold text-[#0E1B33]">Instant drain</span>
                </div>
              </IsoBlock>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2 top-8"
                  style={{ animation: `coinLeak 6s ease-in ${i * 2}s infinite` }}
                >
                  <Coin3D size={22} hue="coral" spin={false} />
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex flex-col items-center">
            <span className="mb-3 text-xs font-semibold text-[#0A7C6E]">PullCord vault</span>
            <div className="anim-bob-slow">
              <IsoBlock width={126} height={102} depth={22} hue="teal" radius={16}>
                <div className="flex flex-col items-center gap-1">
                  <Shield3D size={40} hue="teal" checked />
                  <span className="text-[11px] font-bold text-white">Funds stay put</span>
                </div>
              </IsoBlock>
            </div>
          </div>
        </div>
      </IsoStage>

      <div className="grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="flex items-center gap-4 rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33] sm:flex-col sm:text-center">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8]">
            <IsoBlock width={28} height={24} depth={8} hue="vault" radius={6} showShadow={false} />
            <span
              aria-hidden="true"
              className="absolute top-2 h-3.5 w-3.5 rounded-full border-2 border-[#0E1B33] bg-[#FFCC66]"
              style={{ animation: 'fuelDrop 6s ease-in-out infinite' }}
            />
          </div>
          <div>
            <div className="font-display text-base font-bold text-[#0E1B33]">Sponsor pays the gas</div>
            <p className="mt-0.5 text-xs text-[#0E1B33]/68">
              Emergency sweeps run via Ed25519 fee sponsorship — no stranded XLM required.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33] sm:flex-col sm:text-center">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#E8FAF7]">
            <div className="anim-coin-spin">
              <Shield3D size={38} hue="teal" checked />
            </div>
          </div>
          <div>
            <div className="font-display text-base font-bold text-[#0E1B33]">Post-quantum rescue</div>
            <p className="mt-0.5 text-xs text-[#0E1B33]/68">
              Verified natively inside Soroban using FIPS 204 ML-DSA-65 signatures.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33] sm:flex-col sm:text-center">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#FFF0EE]">
            <div className="relative flex items-center justify-center">
              <div style={{ animation: 'keySnapLeft 6s ease-in-out infinite', transformOrigin: 'center' }}>
                <Key3D size={46} hue="coral" snapped />
              </div>
            </div>
          </div>
          <div>
            <div className="font-display text-base font-bold text-[#0E1B33]">Revocable hot key</div>
            <p className="mt-0.5 text-xs text-[#0E1B33]/68">
              Once pulled, the compromised key bounces off the vault permanently.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

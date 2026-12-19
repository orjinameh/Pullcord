'use client';

import React from 'react';
import { HUE_PALETTE, INK_HEX, type HueName } from '@/lib/palette';

interface Coin3DProps {
  size?: number;
  hue?: HueName;
  symbol?: string;
  spin?: boolean;
  className?: string;
}

export function Coin3D({
  size = 38,
  hue = 'amber',
  symbol = '$',
  spin = true,
  className = '',
}: Coin3DProps) {
  const tones = HUE_PALETTE[hue];
  const thickness = Math.max(5, Math.round(size * 0.19));

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{
        width: size,
        height: size + thickness,
      }}
      aria-hidden="true"
    >
      <div
        className={`relative preserve-3d ${spin ? 'anim-coin-spin' : ''}`}
        style={{
          width: size,
          height: size,
        }}
      >
        <div
          className="absolute inset-0 rounded-full"
          style={{
            backgroundColor: tones.right,
            border: `2px solid ${INK_HEX}`,
            transform: `translateY(${thickness}px) translateZ(-${thickness / 2}px)`,
          }}
        />
        <div
          className="absolute inset-0 rounded-full"
          style={{
            backgroundColor: tones.rim,
            border: `2px solid ${INK_HEX}`,
            transform: `translateY(${Math.round(thickness / 2)}px) translateZ(-${thickness / 4}px)`,
          }}
        />
        <div
          className="absolute inset-0 flex items-center justify-center rounded-full font-display font-extrabold"
          style={{
            backgroundColor: tones.top,
            border: `2px solid ${INK_HEX}`,
            color: INK_HEX,
            fontSize: Math.round(size * 0.46),
            lineHeight: 1,
            boxShadow: `inset 0 2px 0 rgba(255,255,255,0.65), inset 0 -3px 0 ${tones.left}`,
          }}
        >
          {symbol}
        </div>
      </div>
    </div>
  );
}

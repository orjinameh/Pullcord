'use client';

import React from 'react';
import { HUE_PALETTE, INK_HEX, type HueName } from '@/lib/palette';

interface Shield3DProps {
  size?: number;
  hue?: HueName;
  checked?: boolean;
  className?: string;
}

export function Shield3D({
  size = 64,
  hue = 'teal',
  checked = true,
  className = '',
}: Shield3DProps) {
  const tones = HUE_PALETTE[hue];
  const clipId = `shield-clip-${hue}-${size}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: Math.round(size * 1.12) }}
      aria-hidden="true"
    >
      <svg width={size} height={Math.round(size * 1.12)} viewBox="0 0 64 72" className="overflow-visible">
        <defs>
          <clipPath id={clipId}>
            <path d="M 32 4 L 56 13 L 56 34 C 56 50 44 60 32 66 C 20 60 8 50 8 34 L 8 13 Z" />
          </clipPath>
        </defs>
        <path
          d="M 36 8 L 60 17 L 60 38 C 60 54 48 64 36 70 C 24 64 12 54 12 38 L 12 17 Z"
          fill={tones.right}
          stroke={INK_HEX}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M 32 4 L 56 13 L 56 34 C 56 50 44 60 32 66 C 20 60 8 50 8 34 L 8 13 Z"
          fill={tones.left}
          stroke={INK_HEX}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M 32 10 L 49 17 L 49 34 C 49 46 40 54 32 59 C 24 54 15 46 15 34 L 15 17 Z"
          fill={tones.top}
          stroke={INK_HEX}
          strokeWidth="1.6"
          strokeLinejoin="round"
          opacity="0.65"
        />
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="22" height="76" fill="rgba(255,255,255,0.42)" className="anim-sweep" />
        </g>
        {checked && (
          <path
            d="M 22 34 L 29 41 L 43 26"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
}

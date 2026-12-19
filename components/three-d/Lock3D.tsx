'use client';

import React from 'react';
import { HUE_PALETTE, INK_HEX, type HueName } from '@/lib/palette';

interface Lock3DProps {
  size?: number;
  hue?: HueName;
  locked?: boolean;
  className?: string;
}

export function Lock3D({
  size = 56,
  hue = 'vault',
  locked = true,
  className = '',
}: Lock3DProps) {
  const tones = HUE_PALETTE[hue];
  const clipId = `lock-clip-${hue}-${size}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: Math.round(size * 1.12) }}
      aria-hidden="true"
    >
      <svg width={size} height={Math.round(size * 1.12)} viewBox="0 0 64 72" className="overflow-visible">
        <defs>
          <clipPath id={clipId}>
            <rect x="8" y="28" width="44" height="36" rx="10" />
          </clipPath>
        </defs>
        <g
          className="transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
          style={{ transform: locked ? 'translateY(0px)' : 'translateY(-10px)' }}
        >
          <path
            d="M 19 30 L 19 18 C 19 10 24.5 5 30 5 C 35.5 5 41 10 41 18 L 41 30"
            fill="none"
            stroke={INK_HEX}
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 19 30 L 19 18 C 19 10 24.5 5 30 5 C 35.5 5 41 10 41 18 L 41 30"
            fill="none"
            stroke="#DCE5F0"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
        </g>
        <rect x="13" y="33" width="44" height="35" rx="10" fill={tones.right} stroke={INK_HEX} strokeWidth="2.4" />
        <rect x="8" y="28" width="44" height="36" rx="10" fill={tones.left} stroke={INK_HEX} strokeWidth="2.4" />
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="24" width="18" height="46" fill="rgba(255,255,255,0.34)" className="anim-sweep" />
        </g>
        <circle cx="30" cy="44" r="5" fill={INK_HEX} />
        <rect x="27.5" y="45" width="5" height="9" rx="2" fill={INK_HEX} />
      </svg>
    </div>
  );
}

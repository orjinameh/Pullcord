'use client';

import React from 'react';
import { HUE_PALETTE, INK_HEX, type HueName } from '@/lib/palette';

interface Key3DProps {
  size?: number;
  hue?: HueName;
  snapped?: boolean;
  className?: string;
}

export function Key3D({
  size = 68,
  hue = 'coral',
  snapped = false,
  className = '',
}: Key3DProps) {
  const tones = HUE_PALETTE[hue];
  const height = Math.round(size * 0.52);

  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{ width: size, height }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={height}
        viewBox="0 0 80 42"
        className="overflow-visible transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: '42px 21px',
          transform: snapped ? 'rotate(-22deg) translate(-8px, 6px)' : 'none',
        }}
      >
        <g>
          <circle cx="20" cy="24" r="14" fill={tones.right} stroke={INK_HEX} strokeWidth="2.4" />
          <rect x="31" y="19" width="13" height="10" fill={tones.right} stroke={INK_HEX} strokeWidth="2.4" />
          <circle cx="20" cy="19" r="14" fill={tones.left} stroke={INK_HEX} strokeWidth="2.4" />
          <circle cx="18" cy="19" r="5.5" fill="#EEF3F8" stroke={INK_HEX} strokeWidth="2.4" />
          <rect x="31" y="14" width="13" height="10" fill={tones.left} stroke={INK_HEX} strokeWidth="2.4" />
          <line x1="12" y1="10" x2="26" y2="10" stroke="rgba(255,255,255,0.65)" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      </svg>

      <svg
        width={size}
        height={height}
        viewBox="0 0 80 42"
        className="overflow-visible transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: '44px 21px',
          transform: snapped ? 'rotate(24deg) translate(9px, 8px)' : 'none',
        }}
      >
        <g>
          <path
            d="M 43 19 L 73 19 L 73 29 L 67 29 L 67 35 L 61 35 L 61 29 L 55 29 L 55 34 L 49 34 L 49 29 L 43 29 Z"
            fill={tones.right}
            stroke={INK_HEX}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M 43 14 L 73 14 L 73 24 L 67 24 L 67 30 L 61 30 L 61 24 L 55 24 L 55 29 L 49 29 L 49 24 L 43 24 Z"
            fill={tones.left}
            stroke={INK_HEX}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <line x1="46" y1="17.5" x2="68" y2="17.5" stroke="rgba(255,255,255,0.6)" strokeWidth="2" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}

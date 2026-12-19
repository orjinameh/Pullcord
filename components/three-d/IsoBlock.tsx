'use client';

import React from 'react';
import { HUE_PALETTE, INK_HEX, type HueName } from '@/lib/palette';

interface IsoBlockProps {
  width: number;
  height: number;
  depth?: number;
  hue?: HueName;
  radius?: number;
  className?: string;
  children?: React.ReactNode;
  showShadow?: boolean;
  highlight?: boolean;
  opacity?: number;
}

export function IsoBlock({
  width,
  height,
  depth = 20,
  hue = 'vault',
  radius = 12,
  className = '',
  children,
  showShadow = true,
  highlight = true,
  opacity = 1,
}: IsoBlockProps) {
  const tones = HUE_PALETTE[hue];
  const dx = Math.round(depth * 0.72);
  const dy = Math.round(depth * 0.52);
  const totalW = width + dx;
  const totalH = height + dy;

  return (
    <div
      className={`relative preserve-3d ${className}`}
      style={{
        width: totalW,
        height: totalH,
        opacity,
      }}
    >
      {showShadow && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute anim-shadow rounded-[18px]"
          style={{
            left: Math.round(dx * 0.35),
            top: totalH - 6,
            width: width + dx * 0.65,
            height: Math.max(16, Math.round(dy * 1.15)),
            background: INK_HEX,
            filter: 'blur(9px)',
          }}
        />
      )}

      <svg
        width={totalW}
        height={totalH}
        viewBox={`0 0 ${totalW} ${totalH}`}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-visible"
      >
        <path
          d={`M ${radius} ${dy} L ${dx + radius} 0 L ${totalW - radius} 0 Q ${totalW} 0 ${totalW} ${Math.min(radius, dy)} L ${totalW} ${dy + 2} L ${width} ${dy + 2} L 0 ${dy + 2} Q 0 ${dy} ${radius} ${dy} Z`}
          fill={tones.top}
          stroke={INK_HEX}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          points={`${0},${dy + 2} ${dx},${1} ${totalW - 1},${1} ${width},${dy + 2}`}
          fill={tones.top}
          stroke={INK_HEX}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          points={`${width},${dy + 2} ${totalW - 1},${1} ${totalW - 1},${height + 1} ${width},${totalH - 1}`}
          fill={tones.right}
          stroke={INK_HEX}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {highlight && (
          <line
            x1={dx + 8}
            y1={5}
            x2={totalW - 14}
            y2={5}
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}
      </svg>

      <div
        className="absolute flex flex-col items-center justify-center overflow-hidden"
        style={{
          left: 0,
          top: dy,
          width,
          height,
          backgroundColor: tones.left,
          border: `2px solid ${INK_HEX}`,
          borderRadius: radius,
          color: tones.text,
          boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.28)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

'use client';

import React, { useId } from 'react';

export type VaultLampStatus = 'protected' | 'holding' | 'frozen' | 'alert' | 'empty';

interface VaultIllustrationProps {
  status?: VaultLampStatus;
  /** Rotates the center dial pointer in degrees (e.g. when locking/freezing). */
  dialAngle?: number;
  /** Solid black silhouette mode for gallery verification. */
  silhouette?: boolean;
  className?: string;
  size?: number;
  label?: string;
}

const LAMP_COLORS: Record<VaultLampStatus, { main: string; glow: string }> = {
  protected: { main: '#10B5A0', glow: 'rgba(16,181,160,0.45)' },
  holding: { main: '#F5A524', glow: 'rgba(245,165,36,0.5)' },
  frozen: { main: '#FF5A47', glow: 'rgba(255,90,71,0.5)' },
  alert: { main: '#FF5A47', glow: 'rgba(255,90,71,0.5)' },
  empty: { main: '#95A5BD', glow: 'rgba(149,165,189,0.28)' },
};

const BOLT_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const TICK_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

const BOLT_POINTS = BOLT_ANGLES.map((deg) => {
  const rad = (deg * Math.PI) / 180;
  return {
    deg,
    bx: Number((120 + 68 * Math.cos(rad)).toFixed(2)),
    by: Number((124 + 68 * Math.sin(rad)).toFixed(2)),
  };
});

const TICK_LINES = TICK_ANGLES.map((deg) => {
  const rad = (deg * Math.PI) / 180;
  return {
    deg,
    x1: Number((120 + 18.5 * Math.cos(rad)).toFixed(2)),
    y1: Number((124 + 18.5 * Math.sin(rad)).toFixed(2)),
    x2: Number((120 + 23.2 * Math.cos(rad)).toFixed(2)),
    y2: Number((124 + 23.2 * Math.sin(rad)).toFixed(2)),
  };
});

export function VaultIllustration({
  status = 'protected',
  dialAngle = 0,
  silhouette = false,
  className = '',
  size,
  label = 'Round-door PullCord vault',
}: VaultIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const bodyGrad = `${uid}-body`;
  const rimGrad = `${uid}-rim`;
  const faceGrad = `${uid}-face`;
  const dialGrad = `${uid}-dial`;
  const lamp = LAMP_COLORS[status];

  const width = size;
  const height = size ? Math.round((size * 260) / 240) : undefined;

  return (
    <svg
      viewBox="0 0 240 260"
      width={width}
      height={height}
      role="img"
      aria-label={label}
      className={className}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={bodyGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#586CA3" />
          <stop offset="55%" stopColor="#3B4B7A" />
          <stop offset="100%" stopColor="#2A375C" />
        </linearGradient>
        <linearGradient id={rimGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8395C4" />
          <stop offset="50%" stopColor="#6376AA" />
          <stop offset="100%" stopColor="#465787" />
        </linearGradient>
        <linearGradient id={faceGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#364673" />
          <stop offset="100%" stopColor="#222F52" />
        </linearGradient>
        <linearGradient id={dialGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E6ECF5" />
          <stop offset="100%" stopColor="#B8C5D8" />
        </linearGradient>
      </defs>

      {/* Two feet */}
      <rect x="48" y="224" width="36" height="14" rx="5" fill="#232E4D" stroke="#18213A" strokeWidth="1.5" />
      <rect x="156" y="224" width="36" height="14" rx="5" fill="#232E4D" stroke="#18213A" strokeWidth="1.5" />

      {/* Main vault body */}
      <rect
        x="24"
        y="24"
        width="192"
        height="200"
        rx="26"
        fill={`url(#${bodyGrad})`}
        stroke="#222E4E"
        strokeWidth="1.5"
      />
      {/* Top body highlight */}
      <rect x="38" y="30" width="164" height="10" rx="5" fill="#FFFFFF" opacity="0.14" />

      {/* Two hinges on left edge overlapping body */}
      <rect x="16" y="64" width="14" height="26" rx="5" fill="#7D8FB8" stroke="#222E4E" strokeWidth="1.5" />
      <rect x="19" y="67" width="4" height="14" rx="2" fill="#FFFFFF" opacity="0.32" />
      <rect x="16" y="156" width="14" height="26" rx="5" fill="#7D8FB8" stroke="#222E4E" strokeWidth="1.5" />
      <rect x="19" y="159" width="4" height="14" rx="2" fill="#FFFFFF" opacity="0.32" />

      {/* Subtle door recess ring */}
      <circle cx="120" cy="124" r="78" fill="#1D2745" opacity="0.45" />

      {/* Concentric door outer rim */}
      <circle cx="120" cy="124" r="74" fill={`url(#${rimGrad})`} stroke="#222E4E" strokeWidth="1.5" />

      {/* 8 bolts on radius 68 every 45 deg */}
      {BOLT_POINTS.map(({ deg, bx, by }) => (
        <circle
          key={deg}
          cx={bx}
          cy={by}
          r="3.5"
          fill="#DCE5F2"
          stroke="#2E3D66"
          strokeWidth="1"
        />
      ))}

      {/* Concentric inner door face */}
      <circle cx="120" cy="124" r="62" fill={`url(#${faceGrad})`} stroke="#1C2642" strokeWidth="1.5" />

      {/* Subtle glossy crescent highlight on upper-left inner door */}
      <path
        d="M 74 96 A 54 54 0 0 1 132 71"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.16"
      />

      {/* Dial group */}
      <g
        style={{
          transformOrigin: '120px 124px',
          transform: `rotate(${dialAngle}deg)`,
          transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <circle cx="120" cy="124" r="26" fill={`url(#${dialGrad})`} stroke="#222E4E" strokeWidth="1.5" />

        {/* 12 dial tick marks */}
        {TICK_LINES.map(({ deg, x1, y1, x2, y2 }) => (
          <line
            key={deg}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#3B4B7A"
            strokeWidth={deg % 90 === 0 ? 2 : 1.2}
            strokeLinecap="round"
          />
        ))}

        {/* Center knob + pointer line */}
        <circle cx="120" cy="124" r="10" fill="#3B4B7A" stroke="#1E2846" strokeWidth="1.5" />
        <line
          x1="120"
          y1="124"
          x2="120"
          y2="115"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="120" cy="124" r="2.2" fill="#DCE5F0" />
      </g>

      {/* Status lamp at (192, 48) */}
      <circle cx="192" cy="48" r="10" fill={lamp.glow} opacity={silhouette ? 0 : 1} />
      <circle cx="192" cy="48" r="7.5" fill="#1E2947" />
      <circle cx="192" cy="48" r="6" fill={lamp.main} stroke="#1B2540" strokeWidth="1" />
      <circle cx="190" cy="46" r="1.8" fill="#FFFFFF" opacity="0.7" />
    </svg>
  );
}

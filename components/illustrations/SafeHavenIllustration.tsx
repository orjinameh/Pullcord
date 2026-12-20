'use client';

import React, { useId } from 'react';

interface SafeHavenIllustrationProps {
  /** 'check' when funds are protected/arrived, 'lock' when awaiting arrival. */
  variant?: 'check' | 'lock';
  /** Soft arrival pulse animation when funds arrive in the shield. */
  arrived?: boolean;
  /** Muted slate-teal state before sweep. */
  muted?: boolean;
  silhouette?: boolean;
  size?: number;
  className?: string;
  label?: string;
}

const OUTER_SHIELD_D =
  'M 120 18 C 156 18 188 26 212 38 V 118 C 212 178 168 216 120 240 C 72 216 28 178 28 118 V 38 C 52 26 84 18 120 18 Z';
const INNER_SHIELD_D =
  'M 120 34 C 150 34 176 41 196 51 V 116 C 196 167 160 199 120 220 C 80 199 44 167 44 116 V 51 C 64 41 90 34 120 34 Z';

export function SafeHavenIllustration({
  variant = 'check',
  arrived = false,
  muted = false,
  silhouette = false,
  size,
  className = '',
  label = 'Safe Haven shield',
}: SafeHavenIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const outerGrad = `${uid}-outer`;
  const innerGrad = `${uid}-inner`;

  const w = size;
  const h = size ? Math.round((size * 260) / 240) : undefined;

  return (
    <svg
      viewBox="0 0 240 260"
      width={w}
      height={h}
      role="img"
      aria-label={label}
      className={[arrived && !silhouette ? 'anim-shield-pulse' : '', className].filter(Boolean).join(' ') || undefined}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={outerGrad} x1="0" y1="0" x2="0" y2="1">
          {muted ? (
            <>
              <stop offset="0%" stopColor="#94B5B0" />
              <stop offset="100%" stopColor="#6B8E89" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#30CCB8" />
              <stop offset="55%" stopColor="#10B5A0" />
              <stop offset="100%" stopColor="#098777" />
            </>
          )}
        </linearGradient>
        <linearGradient id={innerGrad} x1="0" y1="0" x2="0" y2="1">
          {muted ? (
            <>
              <stop offset="0%" stopColor="#B8D0CC" />
              <stop offset="100%" stopColor="#8AA8A3" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#58E0CE" />
              <stop offset="100%" stopColor="#1CC4AE" />
            </>
          )}
        </linearGradient>
      </defs>

      {/* Soft halo ring on arrival */}
      {arrived && !silhouette && (
        <path
          d={OUTER_SHIELD_D}
          fill="none"
          stroke="#10B5A0"
          strokeWidth="12"
          opacity="0.22"
        />
      )}

      {/* Outer classic symmetrical shield */}
      <path
        d={OUTER_SHIELD_D}
        fill={`url(#${outerGrad})`}
        stroke={muted ? '#55706C' : '#086D60'}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Lighter inner shield */}
      <path
        d={INNER_SHIELD_D}
        fill={`url(#${innerGrad})`}
        opacity="0.72"
      />

      {/* Left-half glossy reflection */}
      <path
        d="M 120 34 C 90 34 64 41 44 51 V 116 C 44 167 80 199 120 220 Z"
        fill="#FFFFFF"
        opacity="0.14"
      />

      {/* Center crisp white check mark or small lock */}
      {variant === 'check' ? (
        <path
          d="M 86 124 L 109 148 L 156 96"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <g>
          <path
            d="M 103 116 V 100 A 17 17 0 0 1 137 100 V 116"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <rect x="92" y="114" width="56" height="44" rx="12" fill="#FFFFFF" />
          <circle cx="120" cy="133" r="5" fill={muted ? '#6B8E89' : '#10B5A0'} />
          <rect x="117.5" y="135" width="5" height="11" rx="2.5" fill={muted ? '#6B8E89' : '#10B5A0'} />
        </g>
      )}
    </svg>
  );
}

'use client';

import React, { useId } from 'react';

interface StrongboxIllustrationProps {
  cracked?: boolean;
  silhouette?: boolean;
  size?: number;
  className?: string;
  label?: string;
}

export function StrongboxIllustration({
  cracked = false,
  silhouette = false,
  size,
  className = '',
  label = 'Standard wallet strongbox',
}: StrongboxIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const bodyGrad = `${uid}-body`;
  const lidGrad = `${uid}-lid`;
  const lockGrad = `${uid}-lock`;

  const w = size;
  const h = size ? Math.round((size * 200) / 240) : undefined;

  return (
    <svg
      viewBox="0 0 240 200"
      width={w}
      height={h}
      role="img"
      aria-label={label}
      className={className}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={bodyGrad} x1="0" y1="0" x2="0" y2="1">
          {cracked ? (
            <>
              <stop offset="0%" stopColor="#A9B3C2" />
              <stop offset="100%" stopColor="#7C8798" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#B8C8DF" />
              <stop offset="100%" stopColor="#859BB9" />
            </>
          )}
        </linearGradient>
        <linearGradient id={lidGrad} x1="0" y1="0" x2="0" y2="1">
          {cracked ? (
            <>
              <stop offset="0%" stopColor="#C3CBD6" />
              <stop offset="100%" stopColor="#99A4B5" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#DFEAFA" />
              <stop offset="100%" stopColor="#AFC1D9" />
            </>
          )}
        </linearGradient>
        <linearGradient id={lockGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={cracked ? '#8B95A6' : '#586A8C'} />
          <stop offset="100%" stopColor={cracked ? '#5F6978' : '#2C3B57'} />
        </linearGradient>
      </defs>

      {/* Handle arch on top of lid */}
      <path
        d="M 92 34 V 20 A 12 12 0 0 1 104 8 H 136 A 12 12 0 0 1 148 20 V 34"
        fill="none"
        stroke="#6B7F9E"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 92 34 V 20 A 12 12 0 0 1 104 8 H 136 A 12 12 0 0 1 148 20 V 34"
        fill="none"
        stroke="#DCE5F2"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* Strongbox body (x20 y50 w200 h130 rx20) */}
      <rect
        x="20"
        y="50"
        width="200"
        height="130"
        rx="20"
        fill={`url(#${bodyGrad})`}
        stroke="#5E708C"
        strokeWidth="1.5"
      />

      {/* Subtle vertical seam lines / corners */}
      <rect x="34" y="82" width="172" height="84" rx="12" fill="#FFFFFF" opacity="0.1" />

      {/* Lid shadow on body */}
      <rect x="20" y="70" width="200" height="8" fill="#1E2D45" opacity="0.14" />

      {/* Lid (x20 y30 w200 h44 rx16) */}
      <rect
        x="20"
        y="30"
        width="200"
        height="44"
        rx="16"
        fill={`url(#${lidGrad})`}
        stroke="#5E708C"
        strokeWidth="1.5"
      />
      {/* Top highlight */}
      <rect x="36" y="36" width="168" height="7" rx="3.5" fill="#FFFFFF" opacity="0.55" />

      {/* Zigzag crack line when cracked */}
      {cracked && (
        <path
          d="M 156 56 L 146 76 L 160 92 L 144 114 L 154 138 L 138 164"
          fill="none"
          stroke="#2E3747"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Padlock shackle arch (stroke 6) */}
      <g
        style={{
          transformOrigin: '130px 88px',
          transform: cracked ? 'rotate(28deg) translateY(-6px)' : 'none',
          transition: 'transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
      >
        <path
          d="M 110 88 V 74 A 10 10 0 0 1 130 74 V 88"
          fill="none"
          stroke={cracked ? '#697485' : '#4E607E'}
          strokeWidth="6"
          strokeLinecap="round"
        />
      </g>

      {/* Padlock body centered (36x30 rx8) */}
      <rect
        x="102"
        y="86"
        width="36"
        height="30"
        rx="8"
        fill={`url(#${lockGrad})`}
        stroke="#222C3F"
        strokeWidth="1.5"
      />
      <rect x="108" y="90" width="24" height="4" rx="2" fill="#FFFFFF" opacity="0.22" />
      {/* Keyhole */}
      <circle cx="120" cy="99" r="3.4" fill="#EEF3F8" />
      <rect x="118.2" y="100" width="3.6" height="8" rx="1.6" fill="#EEF3F8" />
    </svg>
  );
}

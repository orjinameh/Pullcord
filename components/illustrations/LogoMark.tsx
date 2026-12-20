'use client';

import React, { useId } from 'react';

interface LogoMarkProps {
  size?: number;
  className?: string;
  silhouette?: boolean;
}

/** Brand logo mark: symmetrical teal shield paired with a coral emergency pull cord. */
export function LogoMark({ size = 32, className = '', silhouette = false }: LogoMarkProps) {
  const uid = useId().replace(/:/g, '');
  const shieldGrad = `${uid}-s`;
  const cordGrad = `${uid}-c`;

  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      role="img"
      aria-label="PullCord logo"
      className={className}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={shieldGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#32CEBA" />
          <stop offset="100%" stopColor="#0C9684" />
        </linearGradient>
        <linearGradient id={cordGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF8575" />
          <stop offset="100%" stopColor="#E04331" />
        </linearGradient>
      </defs>

      {/* Clean symmetrical shield */}
      <path
        d="M 20 3 C 26 3 31 4.5 35 6.8 V 19.5 C 35 28.5 28 34.2 20 37.5 C 12 34.2 5 28.5 5 19.5 V 6.8 C 9 4.5 14 3 20 3 Z"
        fill={`url(#${shieldGrad})`}
        stroke="#0A6E61"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Subtle lighter left highlight */}
      <path
        d="M 20 6 C 15.2 6 11 7.2 8 9 V 19.5 C 8 26.8 13.4 31.6 20 34.4 Z"
        fill="#FFFFFF"
        opacity="0.14"
      />

      {/* Top anchor bar */}
      <rect x="14.5" y="7.5" width="11" height="2.8" rx="1.4" fill="#FFFFFF" opacity="0.92" />
      {/* Hanging coral cord */}
      <line x1="20" y1="10" x2="20" y2="20.5" stroke={`url(#${cordGrad})`} strokeWidth="3.2" strokeLinecap="round" />
      {/* Ferrule */}
      <rect x="17.8" y="19.5" width="4.4" height="3" rx="1.2" fill="#EEF3F8" />
      {/* Enamel teardrop knob */}
      <path
        d="M 20 22 C 22 22 24 25.5 24 27.8 C 24 30.2 22.2 31.8 20 31.8 C 17.8 31.8 16 30.2 16 27.8 C 16 25.5 18 22 20 22 Z"
        fill={`url(#${cordGrad})`}
        stroke="#FFFFFF"
        strokeWidth="1"
      />
    </svg>
  );
}

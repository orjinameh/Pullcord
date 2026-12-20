'use client';

import React, { useId } from 'react';

interface CoinIllustrationProps {
  /** Animate coin spin via scaleX (1 -> 0.1 -> 1), not 3D rotateY. */
  spin?: boolean;
  silhouette?: boolean;
  size?: number;
  className?: string;
  label?: string;
}

export function CoinIllustration({
  spin = false,
  silhouette = false,
  size = 48,
  className = '',
  label = 'tUSDC coin',
}: CoinIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const coinGrad = `${uid}-coin`;

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role="img"
      aria-label={label}
      className={[spin && !silhouette ? 'anim-coin-scale-x' : '', className].filter(Boolean).join(' ') || undefined}
      style={{
        transformOrigin: 'center center',
        ...(silhouette ? { filter: 'brightness(0)' } : undefined),
      }}
    >
      <defs>
        <radialGradient id={coinGrad} cx="36%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFE285" />
          <stop offset="55%" stopColor="#F2B632" />
          <stop offset="100%" stopColor="#C98A14" />
        </radialGradient>
      </defs>

      <circle
        cx="24"
        cy="24"
        r="18"
        fill={`url(#${coinGrad})`}
        stroke="#9F6908"
        strokeWidth="1.5"
      />
      <circle
        cx="24"
        cy="24"
        r="15"
        fill="none"
        stroke="#A6700C"
        strokeWidth="1.4"
        opacity="0.65"
      />
      {/* Highlight arc at top-left */}
      <path
        d="M 12.8 18 A 13 13 0 0 1 19.5 11.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Bold centered $ */}
      <text
        x="24"
        y="24.5"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="19"
        fontWeight="800"
        fill="#754900"
        fontFamily="var(--font-display), system-ui, sans-serif"
      >
        $
      </text>
    </svg>
  );
}

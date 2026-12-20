'use client';

import React, { useId } from 'react';

interface KeyIllustrationProps {
  snapped?: boolean;
  silhouette?: boolean;
  size?: number;
  className?: string;
  label?: string;
}

export function KeyIllustration({
  snapped = false,
  silhouette = false,
  size = 80,
  className = '',
  label = 'Key',
}: KeyIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const goldGrad = `${uid}-gold`;

  const w = size;
  const h = Math.round((size * 40) / 80);

  return (
    <svg
      viewBox="0 0 80 40"
      width={w}
      height={h}
      role="img"
      aria-label={label}
      className={className}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={goldGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE184" />
          <stop offset="55%" stopColor="#F2B632" />
          <stop offset="100%" stopColor="#C98A14" />
        </linearGradient>
      </defs>

      {snapped ? (
        <g>
          {/* Left broken half tilted up */}
          <g transform="translate(0 -1) rotate(-11 26 20)">
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M 20 8 A 12 12 0 1 1 20 32 A 12 12 0 1 1 20 8 Z M 20 15 A 5 5 0 1 0 20 25 A 5 5 0 1 0 20 15 Z"
              fill={`url(#${goldGrad})`}
              stroke="#9F6908"
              strokeWidth="1.4"
            />
            <path
              d="M 30 16 H 44 L 40 20 L 44 24 H 30 Z"
              fill={`url(#${goldGrad})`}
              stroke="#9F6908"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </g>
          {/* Right broken half tilted down */}
          <g transform="translate(3 1) rotate(11 58 21)">
            <path
              d="M 46 16 H 70 A 4 4 0 0 1 74 20 A 4 4 0 0 1 70 24 H 46 L 42 20 Z"
              fill={`url(#${goldGrad})`}
              stroke="#9F6908"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <rect x="54" y="23" width="6" height="8" rx="2" fill={`url(#${goldGrad})`} stroke="#9F6908" strokeWidth="1.3" />
            <rect x="63" y="23" width="6" height="10.5" rx="2" fill={`url(#${goldGrad})`} stroke="#9F6908" strokeWidth="1.3" />
          </g>
        </g>
      ) : (
        <g>
          {/* Shaft (8 tall, ~42 long) */}
          <rect
            x="28"
            y="16"
            width="44"
            height="8"
            rx="4"
            fill={`url(#${goldGrad})`}
            stroke="#9F6908"
            strokeWidth="1.4"
          />
          {/* Two small teeth */}
          <rect
            x="53"
            y="22.5"
            width="6"
            height="9.5"
            rx="2"
            fill={`url(#${goldGrad})`}
            stroke="#9F6908"
            strokeWidth="1.4"
          />
          <rect
            x="62.5"
            y="22.5"
            width="6"
            height="12.5"
            rx="2"
            fill={`url(#${goldGrad})`}
            stroke="#9F6908"
            strokeWidth="1.4"
          />
          {/* Round bow (r=12) with transparent hole (r=5) */}
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M 20 8 A 12 12 0 1 1 20 32 A 12 12 0 1 1 20 8 Z M 20 15 A 5 5 0 1 0 20 25 A 5 5 0 1 0 20 15 Z"
            fill={`url(#${goldGrad})`}
            stroke="#9F6908"
            strokeWidth="1.4"
          />
          {/* Subtle top highlight */}
          <line x1="34" y1="18.2" x2="67" y2="18.2" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
          <path
            d="M 12.5 16 A 9 9 0 0 1 21 11"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.65"
          />
        </g>
      )}
    </svg>
  );
}

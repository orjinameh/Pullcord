'use client';

import React, { useId } from 'react';

interface ThiefIllustrationProps {
  silhouette?: boolean;
  size?: number;
  className?: string;
  label?: string;
}

export function ThiefIllustration({
  silhouette = false,
  size,
  className = '',
  label = 'Masked burglar bust',
}: ThiefIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const shirtGrad = `${uid}-shirt`;
  const skinGrad = `${uid}-skin`;
  const beanieGrad = `${uid}-beanie`;

  const w = size;
  const h = size ? Math.round((size * 170) / 160) : undefined;

  return (
    <svg
      viewBox="0 0 160 170"
      width={w}
      height={h}
      role="img"
      aria-label={label}
      className={className}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={shirtGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1D2F54" />
          <stop offset="100%" stopColor="#0E1B33" />
        </linearGradient>
        <linearGradient id={skinGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#DDD8E8" />
          <stop offset="100%" stopColor="#BEB8CE" />
        </linearGradient>
        <linearGradient id={beanieGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3B4254" />
          <stop offset="100%" stopColor="#1D222E" />
        </linearGradient>
      </defs>

      {/* Shoulders: rounded trapezoid in ink navy */}
      <path
        d="M 46 116 H 114 C 128 116 142 130 144 150 C 145 159 138 164 128 164 H 32 C 22 164 15 159 16 150 C 18 130 32 116 46 116 Z"
        fill={`url(#${shirtGrad})`}
        stroke="#0A1426"
        strokeWidth="1.5"
      />
      {/* Lighter collar line */}
      <path
        d="M 58 118 Q 80 135 102 118"
        fill="none"
        stroke="#4E6391"
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Neck */}
      <rect x="69" y="106" width="22" height="17" rx="8" fill="#B8B1C7" />

      {/* Ears */}
      <circle cx="40" cy="80" r="6.5" fill="#C4BDD3" stroke="#9C95AD" strokeWidth="1" />
      <circle cx="120" cy="80" r="6.5" fill="#C4BDD3" stroke="#9C95AD" strokeWidth="1" />

      {/* Head: circle cx80 cy78 r40 */}
      <circle
        cx="80"
        cy="78"
        r="40"
        fill={`url(#${skinGrad})`}
        stroke="#9A93AB"
        strokeWidth="1.5"
      />

      {/* Beanie dome */}
      <path
        d="M 38 56 C 38 28 54 14 80 14 C 106 14 122 28 122 56 Z"
        fill={`url(#${beanieGrad})`}
        stroke="#141821"
        strokeWidth="1.5"
      />
      {/* Subtle beanie crown highlight */}
      <path
        d="M 52 38 C 58 24 72 20 84 20"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.16"
      />
      {/* Beanie ribbed band (~14px tall) */}
      <rect
        x="34"
        y="46"
        width="92"
        height="15"
        rx="7.5"
        fill="#262C3A"
        stroke="#141821"
        strokeWidth="1.5"
      />
      {[48, 60, 72, 84, 96, 108].map((rx) => (
        <line
          key={rx}
          x1={rx}
          y1="49"
          x2={rx}
          y2="58"
          stroke="#465066"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.65"
        />
      ))}

      {/* Dark rounded eye mask (x44 y72 w72 h26 rx13) */}
      <rect
        x="44"
        y="72"
        width="72"
        height="26"
        rx="13"
        fill="#161C29"
        stroke="#0B0F17"
        strokeWidth="1.2"
      />
      {/* White eye holes */}
      <ellipse cx="66" cy="85" rx="9" ry="7" fill="#FFFFFF" />
      <ellipse cx="94" cy="85" rx="9" ry="7" fill="#FFFFFF" />
      {/* Small teal pupils */}
      <circle cx="68.5" cy="85.5" r="3.6" fill="#10B5A0" />
      <circle cx="96.5" cy="85.5" r="3.6" fill="#10B5A0" />
      <circle cx="69.6" cy="84" r="1.2" fill="#FFFFFF" />
      <circle cx="97.6" cy="84" r="1.2" fill="#FFFFFF" />

      {/* Slightly angled sneaky brows */}
      <line x1="56" y1="68" x2="73" y2="72" stroke="#161C29" strokeWidth="3.2" strokeLinecap="round" />
      <line x1="104" y1="68" x2="87" y2="72" stroke="#161C29" strokeWidth="3.2" strokeLinecap="round" />

      {/* Small smirk under mask */}
      <path
        d="M 70 105 Q 81 110 92 102"
        fill="none"
        stroke="#5D566B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

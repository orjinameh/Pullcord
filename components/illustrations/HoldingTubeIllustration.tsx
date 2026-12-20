'use client';

import React, { useId } from 'react';

export type TubeTone = 'amber' | 'teal' | 'slate';

interface HoldingTubeIllustrationProps {
  tone?: TubeTone;
  silhouette?: boolean;
  width?: number;
  height?: number;
  className?: string;
  label?: string;
  /** Optional SVG elements (e.g. moving coins) clipped inside the capsule. */
  children?: React.ReactNode;
}

const TONE_MAP: Record<TubeTone, { glow: string; fillTop: string; fillBot: string; edge: string }> = {
  amber: {
    glow: 'rgba(245,165,36,0.34)',
    fillTop: '#FFF8E8',
    fillBot: '#FDE8BA',
    edge: '#B57B14',
  },
  teal: {
    glow: 'rgba(16,181,160,0.28)',
    fillTop: '#ECFCF9',
    fillBot: '#C5F0EA',
    edge: '#0B7D6F',
  },
  slate: {
    glow: 'rgba(133,153,179,0.2)',
    fillTop: '#F4F8FC',
    fillBot: '#DCE5F0',
    edge: '#6A7E99',
  },
};

export function HoldingTubeIllustration({
  tone = 'slate',
  silhouette = false,
  width,
  height,
  className = '',
  label = 'Holding lane glass tube',
  children,
}: HoldingTubeIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const glassGrad = `${uid}-glass`;
  const capGrad = `${uid}-cap`;
  const innerClip = `${uid}-clip`;
  const colors = TONE_MAP[tone];

  const h = height ?? (width ? Math.round((width * 80) / 360) : undefined);

  return (
    <svg
      viewBox="0 0 360 80"
      width={width}
      height={h}
      role="img"
      aria-label={label}
      className={className}
      style={silhouette ? { filter: 'brightness(0)' } : undefined}
    >
      <defs>
        <linearGradient id={glassGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colors.fillTop} stopOpacity="0.92" />
          <stop offset="52%" stopColor={colors.fillBot} stopOpacity="0.72" />
          <stop offset="100%" stopColor={colors.fillTop} stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={capGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#B8C7DC" />
          <stop offset="50%" stopColor="#8599B3" />
          <stop offset="100%" stopColor="#5C6F8C" />
        </linearGradient>
        <clipPath id={innerClip}>
          <rect x="24" y="18" width="312" height="44" rx="22" />
        </clipPath>
      </defs>

      {/* Soft amber/teal ambient glow behind tube */}
      {tone !== 'slate' && !silhouette && (
        <rect
          x="22"
          y="16"
          width="316"
          height="48"
          rx="24"
          fill={colors.glow}
        />
      )}

      {/* Main translucent capsule body (rx = half height = 24) */}
      <rect
        x="22"
        y="16"
        width="316"
        height="48"
        rx="24"
        fill={`url(#${glassGrad})`}
        stroke={colors.edge}
        strokeWidth="1.5"
      />

      {/* Inner amber/tone bottom reflection */}
      <rect
        x="30"
        y="50"
        width="300"
        height="10"
        rx="5"
        fill={tone === 'amber' ? '#F5A524' : tone === 'teal' ? '#10B5A0' : '#8599B3'}
        opacity="0.16"
      />

      {/* Clipped interior layer for moving coins */}
      <g clipPath={`url(#${innerClip})`}>{children}</g>

      {/* Crisp thin white highlight streak along top */}
      <rect
        x="40"
        y="22"
        width="280"
        height="5.5"
        rx="2.75"
        fill="#FFFFFF"
        opacity="0.72"
      />

      {/* Flange end-caps */}
      <rect
        x="10"
        y="10"
        width="16"
        height="60"
        rx="6"
        fill={`url(#${capGrad})`}
        stroke="#3B495E"
        strokeWidth="1.5"
      />
      <circle cx="18" cy="20" r="2" fill="#DCE5F2" opacity="0.85" />
      <circle cx="18" cy="60" r="2" fill="#2B374A" opacity="0.55" />

      <rect
        x="334"
        y="10"
        width="16"
        height="60"
        rx="6"
        fill={`url(#${capGrad})`}
        stroke="#3B495E"
        strokeWidth="1.5"
      />
      <circle cx="342" cy="20" r="2" fill="#DCE5F2" opacity="0.85" />
      <circle cx="342" cy="60" r="2" fill="#2B374A" opacity="0.55" />
    </svg>
  );
}

interface HoldingCountdownBadgeProps {
  remainingSecs: number;
  totalSecs: number;
  className?: string;
}

/** Separate circular countdown ring badge driven by real `executeAfter` time. */
export function HoldingCountdownBadge({
  remainingSecs,
  totalSecs,
  className = '',
}: HoldingCountdownBadgeProps) {
  const safeTotal = Math.max(1, totalSecs);
  const pct = Math.max(0, Math.min(1, remainingSecs / safeTotal));
  const r = 18;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct);

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border border-[#0E1B33]/20 bg-white px-2.5 py-1 shadow-[0_2px_0_rgba(14,27,51,0.12)] ${className}`}
    >
      <svg width="42" height="42" viewBox="0 0 44 44" aria-hidden="true" className="shrink-0">
        <circle cx="22" cy="22" r={r} fill="none" stroke="#EEF3F8" strokeWidth="4" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="#F5A524"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform="rotate(-90 22 22)"
          style={{ transition: 'stroke-dashoffset 0.8s linear' }}
        />
        <text
          x="22"
          y="23"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="10.5"
          fontWeight="700"
          fill="#0E1B33"
          className="font-mono"
        >
          {Math.max(0, Math.round(remainingSecs))}s
        </text>
      </svg>
      <div className="pr-1 text-left text-[10px] leading-tight">
        <div className="font-bold text-[#0E1B33]">Held</div>
        <div className="text-[#0E1B33]/65">Safe to pull</div>
      </div>
    </div>
  );
}

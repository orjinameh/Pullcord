'use client';

import React from 'react';
import { INK_HEX } from '@/lib/palette';

interface Tube3DProps {
  width?: number;
  height?: number;
  tint?: 'amber' | 'teal' | 'coral' | 'slate';
  children?: React.ReactNode;
  className?: string;
}

const TINT_MAP = {
  amber: {
    fill: 'rgba(245, 165, 36, 0.22)',
    edge: 'rgba(245, 165, 36, 0.55)',
    cap: '#FFCC66',
  },
  teal: {
    fill: 'rgba(16, 181, 160, 0.20)',
    edge: 'rgba(16, 181, 160, 0.55)',
    cap: '#52D9C7',
  },
  coral: {
    fill: 'rgba(255, 90, 71, 0.20)',
    edge: 'rgba(255, 90, 71, 0.55)',
    cap: '#FF8C7E',
  },
  slate: {
    fill: 'rgba(92, 112, 168, 0.14)',
    edge: 'rgba(92, 112, 168, 0.35)',
    cap: '#CBD5E1',
  },
};

export function Tube3D({
  width = 220,
  height = 56,
  tint = 'amber',
  children,
  className = '',
}: Tube3DProps) {
  const colors = TINT_MAP[tint];

  return (
    <div className={`relative flex items-center ${className}`} style={{ width, height }}>
      <div
        className="absolute inset-0 overflow-hidden rounded-full"
        style={{
          background: `linear-gradient(180deg, rgba(255,255,255,0.52) 0%, ${colors.fill} 45%, rgba(14,27,51,0.08) 100%)`,
          border: `2px solid ${INK_HEX}`,
          boxShadow: `inset 0 6px 10px rgba(255,255,255,0.55), inset 0 -6px 10px ${colors.edge}, 0 6px 16px rgba(14,27,51,0.12)`,
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-4 right-4 top-1.5 h-2 rounded-full bg-white/55"
        />
      </div>
      <div
        aria-hidden="true"
        className="absolute -left-1.5 top-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: 14,
          height: height + 6,
          backgroundColor: colors.cap,
          border: `2px solid ${INK_HEX}`,
        }}
      />
      <div
        aria-hidden="true"
        className="absolute -right-1.5 top-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: 14,
          height: height + 6,
          backgroundColor: colors.cap,
          border: `2px solid ${INK_HEX}`,
        }}
      />
      <div className="relative z-10 flex h-full w-full items-center justify-center px-3">
        {children}
      </div>
    </div>
  );
}

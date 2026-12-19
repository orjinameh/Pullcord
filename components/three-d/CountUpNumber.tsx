'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';

interface CountUpNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
}

export function CountUpNumber({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  durationMs = 680,
  className = '',
}: CountUpNumberProps) {
  const prefersReducedMotion = useReducedMotionSafe();
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    if (prefersReducedMotion) {
      fromRef.current = value;
      return;
    }

    const startVal = fromRef.current;
    if (startVal === value) return;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      setDisplay(startVal + (value - startVal) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, prefersReducedMotion]);

  const shown = prefersReducedMotion ? value : display;
  const formatted = shown.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

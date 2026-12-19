'use client';

import React, { useRef, useState, useSyncExternalStore } from 'react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';

const TOUCH_QUERY = '(hover: none), (pointer: coarse)';

function subscribeTouch(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia(TOUCH_QUERY);
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getTouchSnapshot() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia(TOUCH_QUERY).matches;
}

function getTouchServerSnapshot() {
  return false;
}

interface IsoStageProps {
  children: React.ReactNode;
  className?: string;
  label: string;
  maxTilt?: number;
  baseRotateX?: number;
  baseRotateY?: number;
  isActive?: boolean;
}

export function IsoStage({
  children,
  className = '',
  label,
  maxTilt = 6,
  baseRotateX = 0,
  baseRotateY = 0,
  isActive = true,
}: IsoStageProps) {
  const prefersReducedMotion = useReducedMotionSafe();
  const containerRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const isTouch = useSyncExternalStore(
    subscribeTouch,
    getTouchSnapshot,
    getTouchServerSnapshot,
  );

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || isTouch || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: -ny * maxTilt * 2,
      y: nx * maxTilt * 2,
    });
  };

  const handlePointerLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  const rotateX = baseRotateX + (prefersReducedMotion ? 0 : tilt.x);
  const rotateY = baseRotateY + (prefersReducedMotion ? 0 : tilt.y);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`scene-perspective relative flex items-center justify-center select-none ${
        !isActive ? 'tab-paused' : ''
      } ${className}`}
    >
      <div
        className={`preserve-3d transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isTouch && !prefersReducedMotion ? 'anim-touch-sway' : ''
        }`}
        style={{
          transform: isTouch
            ? undefined
            : `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

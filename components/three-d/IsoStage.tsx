'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
  /** Natural pixel width of the inner 3D scene; scales down automatically to fit narrower containers. */
  designWidth?: number;
  /** Natural pixel height of the inner 3D scene; scales container height proportionally. */
  designHeight?: number;
  /** Upper bound for automatic scaling (defaults to 1). */
  maxScale?: number;
}

export function IsoStage({
  children,
  className = '',
  label,
  maxTilt = 6,
  baseRotateX = 0,
  baseRotateY = 0,
  isActive = true,
  designWidth,
  designHeight,
  maxScale = 1,
}: IsoStageProps) {
  const prefersReducedMotion = useReducedMotionSafe();
  const containerRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [autoScale, setAutoScale] = useState<number>(1);
  const isTouch = useSyncExternalStore(
    subscribeTouch,
    getTouchSnapshot,
    getTouchServerSnapshot,
  );

  useEffect(() => {
    if (!designWidth || !containerRef.current) return;
    const el = containerRef.current;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width <= 0) return;
      const available = Math.max(120, width - 32);
      const next = Math.min(maxScale, available / designWidth);
      setAutoScale(Number(next.toFixed(3)));
    };

    updateScale();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateScale);
      return () => window.removeEventListener('resize', updateScale);
    }
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [designWidth, maxScale]);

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
  const scaledHeight = designHeight ? Math.max(120, Math.round(designHeight * autoScale)) : undefined;

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={scaledHeight ? { height: `${scaledHeight}px` } : undefined}
      className={`scene-perspective relative flex w-full max-w-full items-center justify-center overflow-visible select-none ${
        !isActive ? 'tab-paused' : ''
      } ${className}`}
    >
      <div
        className="flex items-center justify-center"
        style={
          designWidth
            ? {
                width: `${designWidth}px`,
                height: designHeight ? `${designHeight}px` : undefined,
                transform: `scale(${autoScale})`,
                transformOrigin: 'center center',
                flexShrink: 0,
              }
            : undefined
        }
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
    </div>
  );
}

'use client';

import React, { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { HUE_PALETTE, INK_HEX } from '@/lib/palette';

interface Cord3DProps {
  length?: number;
  draggable?: boolean;
  pulled?: boolean;
  pending?: boolean;
  disabled?: boolean;
  threshold?: number;
  onPull?: () => void;
  className?: string;
  label?: string;
}

export function Cord3D({
  length = 82,
  draggable = false,
  pulled = false,
  pending = false,
  disabled = false,
  threshold = 56,
  onPull,
  className = '',
  label = 'Pull emergency cord',
}: Cord3DProps) {
  const tones = HUE_PALETTE.coral;
  const rawY = useMotionValue(0);
  const springY = useSpring(rawY, { stiffness: 320, damping: 20, mass: 0.9 });
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const startYRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const ropeHeight = useTransform(springY, (v) =>
    Math.max(36, length + (pulled ? 38 : 0) + v),
  );
  const tasselY = useTransform(springY, (v) => (pulled ? 38 : 0) + v);
  const handleScale = useTransform(springY, [0, threshold], [1, 1.1]);

  const canDrag = draggable && !pulled && !disabled && !pending;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!canDrag) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    triggeredRef.current = false;
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || startYRef.current === null) return;
    const delta = Math.max(0, Math.min(threshold + 36, e.clientY - startYRef.current));
    rawY.set(delta);
    setArmed(delta >= threshold);
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    const delta = rawY.get();
    setDragging(false);
    startYRef.current = null;
    if (delta >= threshold && !triggeredRef.current) {
      triggeredRef.current = true;
      rawY.set(threshold + 16);
      setTimeout(() => rawY.set(0), 180);
      setArmed(false);
      onPull?.();
    } else {
      setArmed(false);
      rawY.set(0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!canDrag) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      rawY.set(threshold + 10);
      setTimeout(() => rawY.set(0), 220);
      onPull?.();
    }
  };

  return (
    <div className={`relative flex flex-col items-center ${className}`} style={{ width: 54 }}>
      <div
        aria-hidden="true"
        className="relative z-10 h-4 w-8 rounded-full"
        style={{
          backgroundColor: '#DCE5F0',
          border: `2px solid ${INK_HEX}`,
          boxShadow: '0 2px 0 #0E1B33',
        }}
      />

      <motion.div
        aria-hidden="true"
        className="relative -mt-1 w-3.5 overflow-hidden rounded-full"
        style={{
          height: ropeHeight,
          backgroundColor: tones.left,
          border: `2px solid ${INK_HEX}`,
          backgroundImage:
            'repeating-linear-gradient(135deg, rgba(255,255,255,0.28) 0px, rgba(255,255,255,0.28) 5px, rgba(169,42,29,0.22) 5px, rgba(169,42,29,0.22) 10px)',
        }}
      >
        {pending && (
          <div className="anim-cord-shimmer absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent via-white/80 to-transparent" />
        )}
      </motion.div>

      <motion.button
        type="button"
        aria-label={label}
        disabled={!canDrag}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{
          y: tasselY,
          scale: handleScale,
          touchAction: canDrag ? 'none' : 'auto',
          cursor: canDrag ? (dragging ? 'grabbing' : 'grab') : 'default',
        }}
        className={`group relative -mt-1.5 flex min-h-[44px] min-w-[44px] select-none flex-col items-center rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/45 ${
          canDrag ? 'active:scale-95' : ''
        }`}
      >
        <div
          className="relative z-10 h-3.5 w-7 rounded-full"
          style={{ backgroundColor: '#FFCC66', border: `2px solid ${INK_HEX}` }}
        />
        <div
          className="relative -mt-1 flex h-12 w-11 flex-col items-center justify-end overflow-hidden rounded-t-[18px] rounded-b-[10px] pb-1"
          style={{
            background: armed
              ? `linear-gradient(135deg, ${tones.top} 0%, #FF3B24 65%, ${tones.right} 100%)`
              : `linear-gradient(135deg, ${tones.top} 0%, ${tones.left} 55%, ${tones.right} 100%)`,
            border: `2px solid ${INK_HEX}`,
            boxShadow: armed
              ? '0 6px 0 #0E1B33, 0 0 22px rgba(255,90,71,0.55)'
              : '0 4px 0 #0E1B33',
          }}
        >
          <div className="pointer-events-none absolute left-1.5 top-2 h-6 w-2 rounded-full bg-white/45" />
          <div className="flex items-end gap-1">
            <span className="h-3.5 w-0.5 rounded-full bg-[#0E1B33]/65" />
            <span className="h-4 w-0.5 rounded-full bg-[#0E1B33]/65" />
            <span className="h-3.5 w-0.5 rounded-full bg-[#0E1B33]/65" />
          </div>
          {pending && (
            <div className="anim-cord-shimmer pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-white/55 to-transparent" />
          )}
        </div>
        {canDrag && (
          <span className="mt-2 whitespace-nowrap rounded-full border border-[#0E1B33] bg-white px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[#0E1B33] shadow-[0_2px_0_#0E1B33]">
            {armed ? 'Release!' : 'Drag down'}
          </span>
        )}
      </motion.button>
    </div>
  );
}

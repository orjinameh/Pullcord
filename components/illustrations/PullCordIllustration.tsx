'use client';

import React, { useId, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';

interface RopeStrand {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  isCream: boolean;
}

/**
 * Deterministic arc-length sampling of the S-curve cubic Bezier rope path
 * (M 40 14 C 46 66, 34 118, 40 170 C 43 196, 37 212, 40 226)
 * producing identical braided capsule coordinates on SSR and client (zero hydration drift).
 */
function sampleCubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  const x =
    u * u * u * p0[0] +
    3 * u * u * t * p1[0] +
    3 * u * t * t * p2[0] +
    t * t * t * p3[0];
  const y =
    u * u * u * p0[1] +
    3 * u * u * t * p1[1] +
    3 * u * t * t * p2[1] +
    t * t * t * p3[1];
  return [x, y];
}

function buildRopeStrands(stepPx = 5): RopeStrand[] {
  const seg1: [[number, number], [number, number], [number, number], [number, number]] = [
    [40, 14],
    [59, 60],
    [21, 114],
    [40, 162],
  ];
  const seg2: [[number, number], [number, number], [number, number], [number, number]] = [
    [40, 162],
    [55, 190],
    [25, 208],
    [40, 224],
  ];

  const dense: Array<{ x: number; y: number; s: number }> = [];
  let total = 0;
  let prev = seg1[0];
  dense.push({ x: prev[0], y: prev[1], s: 0 });

  const pushSeg = (seg: typeof seg1, steps: number) => {
    for (let i = 1; i <= steps; i++) {
      const pt = sampleCubic(seg[0], seg[1], seg[2], seg[3], i / steps);
      total += Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
      dense.push({ x: pt[0], y: pt[1], s: total });
      prev = pt;
    }
  };
  pushSeg(seg1, 80);
  pushSeg(seg2, 40);

  const strands: RopeStrand[] = [];
  let idx = 0;
  let count = 0;
  for (let d = 3; d <= total - 3; d += stepPx) {
    while (idx < dense.length - 2 && dense[idx + 1].s < d) idx++;
    const a = dense[idx];
    const b = dense[idx + 1];
    const span = Math.max(0.0001, b.s - a.s);
    const f = Math.min(1, Math.max(0, (d - a.s) / span));
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    const tangentDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const sx = Number(x.toFixed(2));
    const sy = Number(y.toFixed(2));
    strands.push({
      x: sx,
      y: sy,
      rx: Number((sx - 6).toFixed(2)),
      ry: Number((sy - 2).toFixed(2)),
      // Tangent ~90deg downward + 40deg diagonal braid twist
      angle: Number((tangentDeg + 40).toFixed(1)),
      isCream: count % 2 === 1,
    });
    count++;
  }
  return strands;
}

const ROPE_STRANDS = buildRopeStrands(5);
const ROPE_PATH_D = 'M 40 14 C 59 60, 21 114, 40 162 C 55 190, 25 208, 40 224';

interface PullCordIllustrationProps {
  /** Whether the cord is in its pulled-down state (+40px spring translateY). */
  pulled?: boolean;
  /** Gentle idle sway animation around top pivot (+-2 deg). */
  idleSway?: boolean;
  /** Solid black silhouette mode for gallery verification. */
  silhouette?: boolean;
  className?: string;
  size?: number;
  width?: number;
  height?: number;
  label?: string;
}

export function PullCordIllustration({
  pulled = false,
  idleSway = false,
  silhouette = false,
  className = '',
  size,
  width,
  height,
  label = 'Braided emergency pull cord',
}: PullCordIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const ferruleGrad = `${uid}-ferrule`;
  const knobGrad = `${uid}-knob`;
  const bracketGrad = `${uid}-bracket`;

  const w = width ?? (size ? Math.round((size * 80) / 300) : undefined);
  const h = height ?? size;

  return (
    <svg
      viewBox="0 0 80 300"
      width={w}
      height={h}
      role="img"
      aria-label={label}
      className={className}
      style={{
        overflow: 'visible',
        ...(silhouette ? { filter: 'brightness(0)' } : undefined),
      }}
    >
      <defs>
        <linearGradient id={bracketGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#94A6BF" />
          <stop offset="100%" stopColor="#5C6F8C" />
        </linearGradient>
        <linearGradient id={ferruleGrad} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8395AD" />
          <stop offset="45%" stopColor="#DCE5F0" />
          <stop offset="100%" stopColor="#5E718C" />
        </linearGradient>
        <linearGradient id={knobGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF897A" />
          <stop offset="50%" stopColor="#FF5A47" />
          <stop offset="100%" stopColor="#C93829" />
        </linearGradient>
      </defs>

      {/* Top mounting bracket plate (36x10) */}
      <rect
        x="22"
        y="4"
        width="36"
        height="10"
        rx="5"
        fill={`url(#${bracketGrad})`}
        stroke="#2E3C54"
        strokeWidth="1.5"
      />
      <circle cx="29" cy="9" r="1.4" fill="#2E3C54" opacity="0.65" />
      <circle cx="51" cy="9" r="1.4" fill="#2E3C54" opacity="0.65" />

      {/* Swinging rope + ferrule + knob group pivoted from top center (40, 12) */}
      <g
        className={idleSway && !pulled && !silhouette ? 'anim-cord-sway' : ''}
        style={{
          transformOrigin: '40px 12px',
        }}
      >
        {/* Slight vertical extension connector when pulled down so rope stays anchored */}
        {pulled && (
          <line
            x1="40"
            y1="12"
            x2="40"
            y2="54"
            stroke="#E04B3A"
            strokeWidth="9"
            strokeLinecap="round"
          />
        )}

        <g
          style={{
            transform: pulled ? 'translateY(40px)' : 'translateY(0px)',
            transition: 'transform 0.52s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          {/* Braided rope coral base */}
          <path
            d={ROPE_PATH_D}
            fill="none"
            stroke="#E04B3A"
            strokeWidth="9"
            strokeLinecap="round"
          />

          {/* Diagonal braided capsules along path (12x4 every 5px, ~40deg to tangent) */}
          {ROPE_STRANDS.map((st, i) => (
            <rect
              key={i}
              x={st.rx}
              y={st.ry}
              width="12"
              height="4"
              rx="2"
              fill={st.isCream ? '#FFF1E0' : '#FF7261'}
              stroke="#B83426"
              strokeWidth="0.6"
              opacity={st.isCream ? 0.92 : 0.96}
              transform={`rotate(${st.angle} ${st.x} ${st.y})`}
            />
          ))}

          {/* Metal ferrule (14x16) */}
          <rect
            x="33"
            y="222"
            width="14"
            height="16"
            rx="3.5"
            fill={`url(#${ferruleGrad})`}
            stroke="#3B495E"
            strokeWidth="1.2"
          />
          <line x1="34" y1="227" x2="46" y2="227" stroke="#536580" strokeWidth="1" opacity="0.6" />
          <line x1="34" y1="233" x2="46" y2="233" stroke="#536580" strokeWidth="1" opacity="0.6" />

          {/* Small metal ring connecting ferrule to enamel knob */}
          <circle
            cx="40"
            cy="241.5"
            r="4.2"
            fill="none"
            stroke="#7B8DA6"
            strokeWidth="2.4"
          />

          {/* Pear / teardrop enamel knob (28 wide x 44 tall: x=26..54, y=244..288) */}
          <path
            d="M 40 244 C 46 244 48 256 51 264 C 54 272 54.5 280 49.5 284.5 C 46 287.5 43 288 40 288 C 37 288 34 287.5 30.5 284.5 C 25.5 280 26 272 29 264 C 32 256 34 244 40 244 Z"
            fill={`url(#${knobGrad})`}
            stroke="#9E2A1E"
            strokeWidth="1.5"
          />
          {/* Glossy highlight */}
          <path
            d="M 34.5 264 C 32.2 270 31.8 276 34 279.5"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.5"
          />
          <circle cx="36.2" cy="257" r="1.8" fill="#FFFFFF" opacity="0.55" />
        </g>
      </g>
    </svg>
  );
}

interface DraggablePullCordProps {
  draggable?: boolean;
  pulled?: boolean;
  pending?: boolean;
  disabled?: boolean;
  threshold?: number;
  height?: number;
  onPull?: () => void;
  className?: string;
  label?: string;
}

/**
 * Interactive front-view hanging pull cord supporting mouse drag, touch pointer drag
 * (`touch-action: none` on the handle only), and keyboard Enter/Space activation.
 */
export function DraggablePullCord({
  draggable = false,
  pulled = false,
  pending = false,
  disabled = false,
  threshold = 44,
  height = 176,
  onPull,
  className = '',
  label = 'Pull emergency cord',
}: DraggablePullCordProps) {
  const uid = useId().replace(/:/g, '');
  const ferruleGrad = `${uid}-d-ferrule`;
  const knobGrad = `${uid}-d-knob`;
  const bracketGrad = `${uid}-d-bracket`;

  const rawY = useMotionValue(0);
  const springY = useSpring(rawY, { stiffness: 320, damping: 18, mass: 0.9 });
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const startYRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const canDrag = draggable && !pulled && !disabled && !pending;
  const pullOffset = useTransform(springY, (v) => (pulled ? 40 : 0) + v);
  const extendHeight = useTransform(springY, (v) => Math.max(0, (pulled ? 40 : 0) + v));

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!canDrag) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    triggeredRef.current = false;
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || startYRef.current === null) return;
    const delta = Math.max(0, Math.min(threshold + 34, e.clientY - startYRef.current));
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
      rawY.set(threshold + 12);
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
      rawY.set(threshold + 8);
      setTimeout(() => rawY.set(0), 220);
      onPull?.();
    }
  };

  const width = Math.round((height * 80) / 300);

  return (
    <div className={`relative flex flex-col items-center select-none ${className}`} style={{ width: Math.max(48, width) }}>
      <div className="relative" style={{ width, height }}>
        <svg
          viewBox="0 0 80 300"
          width={width}
          height={height}
          aria-hidden="true"
          style={{ overflow: 'visible' }}
        >
          <defs>
            <linearGradient id={bracketGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#94A6BF" />
              <stop offset="100%" stopColor="#5C6F8C" />
            </linearGradient>
            <linearGradient id={ferruleGrad} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8395AD" />
              <stop offset="45%" stopColor="#DCE5F0" />
              <stop offset="100%" stopColor="#5E718C" />
            </linearGradient>
            <linearGradient id={knobGrad} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={armed ? '#FFA094' : '#FF897A'} />
              <stop offset="50%" stopColor={armed ? '#FF3D27' : '#FF5A47'} />
              <stop offset="100%" stopColor="#C93829" />
            </linearGradient>
          </defs>

          <rect
            x="22"
            y="4"
            width="36"
            height="10"
            rx="5"
            fill={`url(#${bracketGrad})`}
            stroke="#2E3C54"
            strokeWidth="1.5"
          />
          <circle cx="29" cy="9" r="1.4" fill="#2E3C54" opacity="0.65" />
          <circle cx="51" cy="9" r="1.4" fill="#2E3C54" opacity="0.65" />

          {/* Dynamic extension line stays anchored to bracket while dragging */}
          <motion.rect
            x="35.5"
            y="12"
            width="9"
            rx="4"
            fill="#E04B3A"
            style={{ height: extendHeight }}
          />

          <motion.g
            className={!dragging && !pulled && !pending ? 'anim-cord-sway' : ''}
            style={{ transformOrigin: '40px 12px', y: pullOffset }}
          >
            <path
              d={ROPE_PATH_D}
              fill="none"
              stroke="#E04B3A"
              strokeWidth="9"
              strokeLinecap="round"
            />
            {ROPE_STRANDS.map((st, i) => (
              <rect
                key={i}
                x={st.rx}
                y={st.ry}
                width="12"
                height="4"
                rx="2"
                fill={st.isCream ? '#FFF1E0' : '#FF7261'}
                stroke="#B83426"
                strokeWidth="0.6"
                opacity={st.isCream ? 0.92 : 0.96}
                transform={`rotate(${st.angle} ${st.x} ${st.y})`}
              />
            ))}

            <rect
              x="33"
              y="222"
              width="14"
              height="16"
              rx="3.5"
              fill={`url(#${ferruleGrad})`}
              stroke="#3B495E"
              strokeWidth="1.2"
            />
            <line x1="34" y1="227" x2="46" y2="227" stroke="#536580" strokeWidth="1" opacity="0.6" />
            <line x1="34" y1="233" x2="46" y2="233" stroke="#536580" strokeWidth="1" opacity="0.6" />

            <circle cx="40" cy="241.5" r="4.2" fill="none" stroke="#7B8DA6" strokeWidth="2.4" />

            <path
              d="M 40 244 C 46 244 48 256 51 264 C 54 272 54.5 280 49.5 284.5 C 46 287.5 43 288 40 288 C 37 288 34 287.5 30.5 284.5 C 25.5 280 26 272 29 264 C 32 256 34 244 40 244 Z"
              fill={`url(#${knobGrad})`}
              stroke="#9E2A1E"
              strokeWidth="1.5"
            />
            <path
              d="M 34.5 264 C 32.2 270 31.8 276 34 279.5"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.5"
            />
            <circle cx="36.2" cy="257" r="1.8" fill="#FFFFFF" opacity="0.55" />
          </motion.g>
        </svg>

        {/* Accessible, >=44x44 touch-target invisible drag handle overlaid over the enamel knob */}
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
            y: pullOffset,
            touchAction: canDrag ? 'none' : 'auto',
            cursor: canDrag ? (dragging ? 'grabbing' : 'grab') : 'default',
          }}
          className="absolute bottom-0 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-transparent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF5A47]/45 disabled:pointer-events-none"
        >
          <span className="sr-only">{label}</span>
        </motion.button>
      </div>

      {canDrag && (
        <span className="mt-1 whitespace-nowrap rounded-full border border-[#0E1B33]/25 bg-white px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[#0E1B33] shadow-[0_1px_0_rgba(14,27,51,0.18)]">
          {armed ? 'Release!' : 'Drag down'}
        </span>
      )}
    </div>
  );
}

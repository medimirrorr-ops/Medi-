'use client';

import clsx from 'clsx';
import type { MouseEvent } from 'react';
import type { Outcome } from '@core/policy';
import type { Side } from '@/lib/db';

const VB_W = 200;
const VB_H = 440;

export interface MapDot {
  id: string;
  x: number;
  y: number;
  outcome?: Outcome;
  active?: boolean;
  label?: string;
}

/** Which body region a point (in 0..1 coordinates) falls in. Front view is mirrored: viewer's left = person's right. */
export function regionAt(side: Side, nx: number, ny: number): string {
  const x = nx * VB_W;
  const y = ny * VB_H;
  const personRight = side === 'front' ? x < 100 : x > 100;
  if (y < 80) return 'head';
  if (y > 398) return 'foot';
  if ((x < 60 || x > 140) && y < 270) {
    if (y > 232) return 'hand';
    return personRight ? 'right_arm' : 'left_arm';
  }
  if (y < 200) {
    if (side === 'front') return y < 142 ? 'chest' : 'abdomen';
    return y < 142 ? 'upper_back' : 'lower_back';
  }
  return personRight ? 'right_leg' : 'left_leg';
}

const DOT: Record<Outcome, string> = {
  see_a_doctor_soon: 'fill-urgent',
  monitor: 'fill-monitor',
  low_concern: 'fill-low',
  cant_tell: 'fill-unsure',
};

export function BodyMap({
  side,
  dots = [],
  onPick,
  onDot,
  className,
  label,
}: {
  side: Side;
  dots?: MapDot[];
  onPick?: (x: number, y: number) => void;
  onDot?: (id: string) => void;
  className?: string;
  label: string;
}) {
  function handle(e: MouseEvent<SVGSVGElement>) {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    const hit = (e.target as Element).closest('[data-body]');
    if (hit) onPick(Math.min(1, Math.max(0, nx)), Math.min(1, Math.max(0, ny)));
  }
  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      className={clsx('h-full w-full select-none', onPick && 'cursor-crosshair', className)}
      onClick={handle}
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id={`skin-${side}`} x1="0" x2="1">
          <stop offset="0" stopColor="#E6DCCB" />
          <stop offset=".5" stopColor="#EFE7DA" />
          <stop offset="1" stopColor="#E3D8C6" />
        </linearGradient>
      </defs>
      <g data-body fill={`url(#skin-${side})`} stroke="#CDBFA8" strokeWidth="1.5" className="transition-colors">
        <ellipse cx="100" cy="40" rx="24" ry="28" />
        <rect x="89" y="62" width="22" height="20" rx="8" />
        <path d="M60 86 Q100 70 140 86 Q147 140 142 200 Q100 214 58 200 Q53 140 60 86Z" />
        <rect x="36" y="88" width="22" height="150" rx="11" transform="rotate(8 47 88)" />
        <rect x="142" y="88" width="22" height="150" rx="11" transform="rotate(-8 153 88)" />
        <ellipse cx="27" cy="250" rx="11" ry="15" />
        <ellipse cx="173" cy="250" rx="11" ry="15" />
        <rect x="63" y="194" width="34" height="210" rx="16" />
        <rect x="103" y="194" width="34" height="210" rx="16" />
        <ellipse cx="79" cy="414" rx="18" ry="9" />
        <ellipse cx="121" cy="414" rx="18" ry="9" />
      </g>
      {side === 'back' && <path d="M100 92 V196" stroke="#CDBFA8" strokeWidth="1.2" strokeDasharray="3 4" pointerEvents="none" />}
      {side === 'front' && (
        <g pointerEvents="none" fill="none" stroke="#CDBFA8" strokeWidth="1.2">
          <path d="M82 122 Q90 128 98 122 M102 122 Q110 128 118 122" />
          <circle cx="100" cy="168" r="1.6" fill="#CDBFA8" />
        </g>
      )}
      {dots.map((d) => (
        <g
          key={d.id}
          transform={`translate(${d.x * VB_W} ${d.y * VB_H})`}
          onClick={(e) => {
            if (onDot) {
              e.stopPropagation();
              onDot(d.id);
            }
          }}
          className={onDot ? 'cursor-pointer' : undefined}
        >
          {d.active && <circle r="13" className="fill-brand/20 animate-pulse2" />}
          <circle r="7.5" className={clsx(d.outcome ? DOT[d.outcome] : 'fill-brand')} stroke="white" strokeWidth="2.5" />
          {d.label && <title>{d.label}</title>}
        </g>
      ))}
    </svg>
  );
}

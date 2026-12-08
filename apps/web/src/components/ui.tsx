'use client';

import clsx from 'clsx';
import { BrandMark, Wordmark } from './BrandMark';
import Link from 'next/link';
import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CircleHelp, Eye, Stethoscope, type LucideIcon } from 'lucide-react';
import type { Outcome } from '@core/policy';
import { openPhoto, type Scan } from '@/lib/db';

// Icons that point along the reading direction flip in right-to-left languages (Urdu).
const MIRRORED = new Set<LucideIcon>([ArrowLeft, ArrowRight]);

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark shadow-sm active:translate-y-px',
  secondary: 'bg-white text-ink border border-line-strong hover:border-ink-faint hover:bg-paper-light',
  ghost: 'text-ink-soft hover:text-ink hover:bg-black/[.04]',
  danger: 'bg-white text-urgent border border-urgent-line hover:bg-urgent-bg',
};
const sizes = { md: 'h-11 px-5 text-[15px]', lg: 'h-14 px-7 text-base', sm: 'h-9 px-3.5 text-sm' };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: keyof typeof sizes;
  icon?: LucideIcon;
  href?: string;
  full?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon: Icon, href, full, className, children, ...rest },
  ref,
) {
  const cls = clsx(
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-150',
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    'disabled:opacity-45 disabled:pointer-events-none select-none',
    variants[variant],
    sizes[size],
    full && 'w-full',
    className,
  );
  const inner = (
    <>
      {Icon && <Icon className={clsx('h-[18px] w-[18px] shrink-0', MIRRORED.has(Icon) && 'rtl:-scale-x-100')} strokeWidth={2.2} />}
      {children}
    </>
  );
  if (href) {
    // External links (maps, tel:) open outside the app; data-* and aria-* props are kept for tests and screen readers.
    const pass = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('data-') || k.startsWith('aria-')));
    if (/^(https?:|tel:)/.test(href))
      return <a href={href} className={cls} {...pass} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{inner}</a>;
    return <Link href={href} className={cls} {...pass}>{inner}</Link>;
  }
  return (
    <button ref={ref} className={cls} {...rest}>
      {inner}
    </button>
  );
});

export function Card({ className, children, as: As = 'div' }: { className?: string; children: ReactNode; as?: any }) {
  return <As className={clsx('rounded-2xl border border-line bg-paper-card shadow-card', className)}>{children}</As>;
}

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
      <div>
        <h1 className="font-display text-[28px] leading-tight tracking-tight text-ink md:text-4xl">{title}</h1>
        {sub && <p className="mt-1.5 max-w-xl text-[15px] text-ink-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export const OUTCOME_STYLE: Record<Outcome, { icon: LucideIcon; text: string; bg: string; line: string; dot: string; solid: string }> = {
  see_a_doctor_soon: { icon: Stethoscope, text: 'text-urgent', bg: 'bg-urgent-bg', line: 'border-urgent-line', dot: 'bg-urgent', solid: 'bg-urgent' },
  monitor: { icon: Eye, text: 'text-monitor', bg: 'bg-monitor-bg', line: 'border-monitor-line', dot: 'bg-monitor', solid: 'bg-monitor' },
  low_concern: { icon: AlertTriangle, text: 'text-low', bg: 'bg-low-bg', line: 'border-low-line', dot: 'bg-low', solid: 'bg-low' },
  cant_tell: { icon: CircleHelp, text: 'text-unsure', bg: 'bg-unsure-bg', line: 'border-unsure-line', dot: 'bg-unsure', solid: 'bg-unsure' },
};

export function OutcomePill({ outcome, label, className }: { outcome: Outcome; label: string; className?: string }) {
  const s = OUTCOME_STYLE[outcome];
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] font-semibold', s.bg, s.text, s.line, className)}>
      <span className={clsx('h-2 w-2 rounded-full', s.dot)} aria-hidden />
      {label}
    </span>
  );
}

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={clsx('inline-flex items-center gap-2.5', className)} dir="ltr">
      <BrandMark className="h-9 w-9" light={light} />
      <Wordmark light={light} />
    </span>
  );
}

/** Object URL for a stored photo Blob, revoked on unmount. */
export function useBlobUrl(blob?: Blob | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/** Decrypts a stored scan photo and returns an object URL for it. */
export function usePhotoUrl(scan?: Pick<Scan, 'photo' | 'photoIv'> | null) {
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    let live = true;
    setBlob(null);
    if (scan) openPhoto(scan).then((b) => live && setBlob(b), (e) => console.error('photo decrypt failed', e));
    return () => {
      live = false;
    };
  }, [scan?.photo, scan?.photoIv]); // eslint-disable-line react-hooks/exhaustive-deps
  return useBlobUrl(blob);
}

export function Photo({ scan, className, alt = '' }: { scan?: Pick<Scan, 'photo' | 'photoIv'> | null; className?: string; alt?: string }) {
  const url = usePhotoUrl(scan);
  return (
    <div className={clsx('overflow-hidden bg-paper', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt={alt} className="h-full w-full object-cover" />}
    </div>
  );
}

export function Toggle({ value, onChange, yes, no, label }: { value: boolean; onChange: (v: boolean) => void; yes: string; no: string; label: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <span className="text-[15px] text-ink">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex shrink-0 rounded-full border border-line bg-paper p-1">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={clsx(
              'min-w-[64px] rounded-full px-3.5 py-2 text-sm font-semibold transition',
              value === v ? (v ? 'bg-ink text-white' : 'bg-white text-ink shadow-sm') : 'text-ink-soft',
            )}
          >
            {v ? yes : no}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx('inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent', className)} />;
}

export function Banner({ tone = 'info', children, icon: Icon }: { tone?: 'info' | 'warn' | 'danger'; children: ReactNode; icon?: LucideIcon }) {
  const tones = {
    info: 'bg-brand-tint text-brand-deep border-brand-soft',
    warn: 'bg-monitor-bg text-monitor border-monitor-line',
    danger: 'bg-urgent-bg text-urgent border-urgent-line',
  };
  return (
    <div className={clsx('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium', tones[tone])} role={tone === 'info' ? 'status' : 'alert'}>
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" />}
      <div>{children}</div>
    </div>
  );
}

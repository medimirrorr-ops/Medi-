'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { Check, ChevronRight, Package } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import type { Order } from '@/lib/api';
import { Status, fmtWhen } from './care';

/** Order progress: placed → ready → (with partner) → received. */
export function OrderSteps({ o }: { o: Order }) {
  const { t } = useT();
  const steps = [
    { key: 'or.step.placed', done: true },
    { key: 'or.step.ready', done: o.status !== 'placed' },
    ...(o.mode === 'delivery' ? [{ key: 'or.step.picked', done: o.status === 'out_for_delivery' || o.status === 'completed' }] : []),
    { key: 'or.step.done', done: o.status === 'completed' },
  ] as const;
  if (o.status === 'cancelled') return <Status status="cancelled" />;
  return (
    <ol className="flex items-start" aria-label={t('or.title')}>
      {steps.map((s, i) => (
        <li key={s.key} className="relative flex flex-1 flex-col items-center text-center">
          {i > 0 && <span className={clsx('absolute end-1/2 top-3.5 h-0.5 w-full -translate-y-1/2', s.done ? 'bg-low' : 'bg-line')} aria-hidden />}
          <span className={clsx('relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2', s.done ? 'border-low bg-low text-white' : 'border-line-strong bg-white')}>
            {s.done && <Check className="h-4 w-4" strokeWidth={3} />}
          </span>
          <span className={clsx('mt-1.5 px-1 text-xs font-semibold leading-tight', s.done ? 'text-ink' : 'text-ink-faint')}>{t(s.key as TKey)}</span>
        </li>
      ))}
    </ol>
  );
}

export function Code({ label, code }: { label: string; code: string }) {
  return (
    <div className="rounded-2xl bg-ink p-5 text-center text-white">
      <p className="text-sm text-white/75">{label}</p>
      <p className="mt-2 font-display text-5xl tracking-[.3em]" dir="ltr" data-testid="code">{code}</p>
    </div>
  );
}

export function OrderRow({ o, href, who }: { o: Order; href: string; who?: string }) {
  const { t, lang } = useT();
  return (
    <Link href={href} className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:shadow-lift" data-testid="order">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand-deep"><Package className="h-6 w-6" /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{who ?? o.shop.name}</span>
          <Status status={o.status} />
        </div>
        <p className="mt-0.5 text-sm text-ink-soft">{t(`or.mode.${o.mode}`)} · {t('or.medicines', { n: o.item_count })} · {fmtWhen(o.created_at, lang)}</p>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-ink-faint rtl:-scale-x-100" />
    </Link>
  );
}

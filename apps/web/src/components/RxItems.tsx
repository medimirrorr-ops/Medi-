'use client';

import clsx from 'clsx';
import { Check, Lock, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { RxItem } from '@/lib/api';

/** The medicines on a prescription. With `available`, each row shows whether a shop has it. */
export function RxItems({ items, available }: { items: RxItem[]; available?: Record<string, boolean> }) {
  const { t } = useT();
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => {
        const has = available ? !!available[i.id] : undefined;
        return (
          <li key={i.id} className="flex items-start gap-3 py-3">
            {has !== undefined && (
              <span className={clsx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full', has ? 'bg-low text-white' : 'bg-line text-ink-faint')}>
                {has ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <X className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className={clsx('font-semibold', has === false ? 'text-ink-faint line-through' : 'text-ink')}>
                {i.name} {i.strength && <span className="font-normal text-ink-soft">{i.strength}</span>} {i.form && <span className="font-normal text-ink-soft">· {i.form}</span>}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-ink-soft">
                {i.dose && <span>{t('rx.dose')}: <b className="font-semibold text-ink" dir="ltr">{i.dose}</b></span>}
                {i.days > 0 && <span>{t('rx.days')}: <b className="font-semibold text-ink">{i.days}</b></span>}
                {i.quantity && <span>{t('rx.qty')}: <b className="font-semibold text-ink">{i.quantity}</b></span>}
              </p>
              {i.restricted && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-monitor"><Lock className="h-3 w-3" />{t('rx.restricted')}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

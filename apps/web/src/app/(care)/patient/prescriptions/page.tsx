'use client';

import Link from 'next/link';
import { ChevronRight, Pill, Store } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Prescription } from '@/lib/api';
import { Empty, Load, Title, fmtWhen, useApi } from '@/components/care';

export default function PatientPrescriptions() {
  const { t, lang } = useT();
  const list = useApi<Prescription[]>('/prescriptions', 20000);
  return (
    <>
      <Title>{t('rx.title')}</Title>
      <Load q={list}>
        {(l) =>
          l.length ? (
            <div className="space-y-3">
              {l.map((r) => (
                <Link key={r.id} href={`/patient/prescriptions/${r.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:shadow-lift" data-testid="rx">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand-deep"><Pill className="h-6 w-6" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{t('rx.from', { name: r.doctor.name })}</p>
                    <p className="mt-0.5 text-sm text-ink-soft">{fmtWhen(r.created_at, lang)} · {t('or.medicines', { n: r.items.length })}</p>
                    {!!r.offers?.length && !r.order_id && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-low"><Store className="h-3.5 w-3.5" />{t('rx.offers')}: {r.offers.length}</p>
                    )}
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-faint rtl:-scale-x-100" />
                </Link>
              ))}
            </div>
          ) : (
            <Empty icon={Pill}>{t('rx.empty')}</Empty>
          )
        }
      </Load>
    </>
  );
}

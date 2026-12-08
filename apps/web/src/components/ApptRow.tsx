'use client';

import Link from 'next/link';
import { Building2, ChevronRight, ImageIcon, UserRound } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Appointment } from '@/lib/api';
import { Status, fmtWhen } from './care';

/** One appointment in a list; the doctor sees the patient, the patient sees the doctor. */
export function ApptRow({ a, href, forDoctor, actions }: { a: Appointment; href: string; forDoctor?: boolean; actions?: React.ReactNode }) {
  const { t, lang } = useT();
  return (
    <div className="rounded-2xl border border-line bg-white shadow-card transition hover:shadow-lift" data-testid="appt">
      <Link href={href} className="flex items-center gap-4 p-4">
        <div className="flex w-16 shrink-0 flex-col items-center rounded-xl bg-paper-light py-2 text-center">
          <span className="text-xs font-semibold uppercase text-ink-faint">{fmtWhen(a.start_at, lang, { month: 'short' })}</span>
          <span className="font-display text-2xl leading-none text-ink">{fmtWhen(a.start_at, lang, { day: 'numeric' })}</span>
          <span className="mt-0.5 text-xs font-semibold text-ink-soft">{fmtWhen(a.start_at, lang, { hour: 'numeric', minute: '2-digit' })}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              {forDoctor ? <UserRound className="h-4 w-4 text-ink-faint" /> : null}
              {forDoctor ? a.patient_name : a.doctor.name}
              {forDoctor && a.patient_age != null && <span className="font-normal text-ink-soft">· {t('ap.age', { age: a.patient_age })}</span>}
            </span>
            <Status status={a.status} />
            {a.token_no != null && a.status !== 'cancelled' && (
              <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-white" data-testid="token">{t('ps.token', { n: a.token_no })}</span>
            )}
          </div>
          {forDoctor ? (
            a.reason && <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{a.reason}</p>
          ) : (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft"><Building2 className="h-3.5 w-3.5" />{a.doctor.facility}{a.doctor.city && `, ${a.doctor.city}`}</p>
          )}
          {a.scan && <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-brand"><ImageIcon className="h-3.5 w-3.5" />{t('ap.scan_shared')}</p>}
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-ink-faint rtl:-scale-x-100" />
      </Link>
      {actions && <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">{actions}</div>}
    </div>
  );
}

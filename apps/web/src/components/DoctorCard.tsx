'use client';

import { BadgeCheck, Building2, Languages, MapPin, Star, Stethoscope } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import type { Doctor } from '@/lib/api';
import { Button } from './ui';
import { Money } from './care';

export function DoctorCard({ d, action = true }: { d: Doctor; action?: boolean }) {
  const { t } = useT();
  const govt = d.facility_type !== 'clinic';
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:shadow-lift sm:flex-row sm:items-center md:p-5" data-testid="doctor-card">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-tint text-brand-deep">
        <Stethoscope className="h-7 w-7" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[17px] font-semibold text-ink">{d.name}</h2>
          {d.specialty === 'dermatology' && <span className="rounded-full bg-low-bg px-2 py-0.5 text-xs font-semibold text-low">{t('spec.dermatology')}</span>}
          {govt && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand-deep">{t(`ftype.${d.facility_type}` as TKey)}</span>}
        </div>
        <p className="mt-0.5 text-sm text-ink-soft">
          {[d.qualification, d.specialty !== 'dermatology' && t(`spec.${d.specialty}` as TKey)].filter(Boolean).join(' · ')}
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-soft">
          <span className="flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{d.facility}{d.city && `, ${d.city}`}</span>
          {d.distance_km != null && <span className="flex items-center gap-1 font-semibold text-ink"><MapPin className="h-3.5 w-3.5" />{t('pt.find.away', { km: d.distance_km })}</span>}
          {d.languages && <span className="flex items-center gap-1"><Languages className="h-3.5 w-3.5" />{d.languages}</span>}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {d.rating != null ? (
            <span className="flex items-center gap-1 font-semibold text-ink" data-testid="doctor-rating"><Star className="h-3.5 w-3.5 fill-sun text-sun" />{t('dr.rating', { r: d.rating, n: d.reviews })}</span>
          ) : (
            <span className="text-ink-faint">{t('dr.new')}</span>
          )}
          {d.registration_no && (
            <span className="flex items-center gap-1 text-ink-soft" title={t('dr.verified')}><BadgeCheck className="h-3.5 w-3.5 text-low" />{t('dr.reg', { no: d.registration_no })}</span>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
        <span className="text-[15px] font-semibold text-ink">{d.fee ? t('pt.find.fee', { n: d.fee }) : <Money n={0} />}</span>
        {action && (
          <Button href={`/patient/doctors/${d.id}`} size="sm" data-testid="book-doctor">
            {t('pt.find.book')}
          </Button>
        )}
      </div>
    </article>
  );
}

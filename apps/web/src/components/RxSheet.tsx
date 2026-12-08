'use client';

// A printable prescription (Telemedicine Practice Guidelines 2020 fields) and calendar reminders for the medicines.
import { BellRing, Printer } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Prescription } from '@/lib/api';
import { download, medicineIcs } from '@/lib/ics';
import { Button } from './ui';
import { fmtWhen } from './care';

export function RxActions({ rx }: { rx: Prescription }) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button variant="secondary" size="sm" icon={Printer} onClick={() => window.print()} data-testid="rx-print">{t('rx.print')}</Button>
      {rx.items.length > 0 && (
        <Button
          variant="secondary"
          size="sm"
          icon={BellRing}
          onClick={() => download(medicineIcs(rx.id, rx.items, (name) => t('rx.remind.event', { name })), `medicines-${rx.id}.ics`)}
          data-testid="rx-remind"
        >
          {t('rx.remind')}
        </Button>
      )}
    </div>
  );
}

/** Shown only when printing. */
export function RxSheet({ rx }: { rx: Prescription }) {
  const { t, lang } = useT();
  const d = rx.doctor;
  return (
    <section className="hidden text-[13px] text-black print:block" aria-hidden>
      <header className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-xl font-bold">{d.name}</p>
          {d.qualification && <p>{d.qualification}</p>}
          <p>{t('dr.reg', { no: d.registration_no })}</p>
          <p>{[d.facility, d.address, d.city].filter(Boolean).join(', ')}</p>
        </div>
        <div className="text-end">
          <p className="text-2xl font-bold">℞ {t('rx.sheet.title')}</p>
          <p>{t('rx.sheet.date')}: {fmtWhen(rx.created_at, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
          <p>{t('rx.sheet.mode')}: {t(rx.mode === 'video' ? 'ap.mode.video' : 'ap.mode.in_person')}</p>
          <p className="text-[11px]">#{rx.id}</p>
        </div>
      </header>
      <p className="mt-3">
        <b>{t('rx.sheet.patient')}:</b> {rx.patient_name}
        {rx.patient_age != null && ` · ${t('ap.age', { age: rx.patient_age })}`}
      </p>
      {rx.diagnosis_note && <p className="mt-2"><b>{t('rx.note')}:</b> {rx.diagnosis_note}</p>}
      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-start">
            <th className="py-1 text-start">#</th>
            <th className="py-1 text-start">{t('rx.sheet.medicine')}</th>
            <th className="py-1 text-start">{t('rx.sheet.dose')}</th>
            <th className="py-1 text-start">{t('rx.sheet.days')}</th>
            <th className="py-1 text-start">{t('rx.sheet.qty')}</th>
          </tr>
        </thead>
        <tbody>
          {rx.items.map((i, n) => (
            <tr key={i.id} className="border-b border-gray-300 align-top">
              <td className="py-1.5 pe-2">{n + 1}</td>
              <td className="py-1.5 pe-2 font-semibold">{[i.name, i.strength, i.form].filter(Boolean).join(' · ')}</td>
              <td className="py-1.5 pe-2">{i.dose}</td>
              <td className="py-1.5 pe-2">{i.days || ''}</td>
              <td className="py-1.5">{i.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rx.advice && <p className="mt-3"><b>{t('rx.sheet.advice')}:</b> {rx.advice}</p>}
      <div className="mt-10 flex justify-end"><p className="border-t border-black px-6 pt-1">{d.name}</p></div>
      <p className="mt-6 text-[11px]">{t('rx.sheet.footer')}</p>
    </section>
  );
}

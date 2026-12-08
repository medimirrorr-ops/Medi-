'use client';

// My patients: everyone who booked with this doctor, grouped by person, with their visits (newest first).
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronRight, Search, Users } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Appointment } from '@/lib/api';
import { Empty, Load, Status, Title, fmtWhen, useApi } from '@/components/care';

type Person = { key: string; name: string; phone: string; age: number | null; sex: string | null; abha: string | null; visits: Appointment[] };

function group(rows: Appointment[]): Person[] {
  const by = new Map<string, Person>();
  for (const a of rows) {
    const p = a.patient;
    const key = p?.phone ?? a.patient_name;
    const cur = by.get(key) ?? { key, name: p?.name ?? a.patient_name, phone: p?.phone ?? '', age: p?.age ?? a.patient_age, sex: p?.sex ?? null, abha: p?.abha ?? null, visits: [] };
    cur.visits.push(a);
    by.set(key, cur);
  }
  return [...by.values()];
}

export default function Patients() {
  const { t, lang } = useT();
  const q = useApi<Appointment[]>('/appointments?scope=all');
  const [s, setS] = useState('');
  const people = useMemo(() => group(q.data ?? []), [q.data]);
  const shown = people.filter((p) => !s.trim() || (p.name + ' ' + p.phone).toLowerCase().includes(s.trim().toLowerCase()));
  const sexes = t('au.sex.opts').split('|');
  return (
    <>
      <Title sub={t('ps.patients.sub')}>{t('ps.patients')}</Title>
      <label className="relative mb-5 block">
        <span className="sr-only">{t('ps.patients.search')}</span>
        <Search className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-faint" />
        <input type="search" value={s} onChange={(e) => setS(e.target.value)} placeholder={t('ps.patients.search')}
          className="h-12 w-full rounded-xl border border-line-strong bg-white ps-12 pe-4 text-[16px] outline-none focus:border-brand focus:ring-4 focus:ring-brand/15" data-testid="patient-search" />
      </label>
      <Load q={q}>
        {() =>
          shown.length ? (
            <ul className="space-y-3" data-testid="patients">
              {shown.map((p) => (
                <li key={p.key} className="rounded-2xl border border-line bg-white p-4 shadow-card" data-testid="patient">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[17px] font-semibold text-ink">{p.name}</p>
                    <p className="text-[13px] text-ink-faint">
                      {t('ps.patients.visits', { n: p.visits.length })} · {t('ps.patients.last', { date: fmtWhen(p.visits[0].start_at, lang, { day: 'numeric', month: 'short', year: 'numeric' }) })}
                    </p>
                  </div>
                  <p className="mt-0.5 text-[14px] text-ink-soft">
                    <span dir="ltr">{p.phone}</span>
                    {p.age != null && ` · ${t('ap.age', { age: p.age })}`}
                    {p.sex && ` · ${sexes[['female', 'male', 'other'].indexOf(p.sex)] ?? ''}`}
                    {p.abha && <> · ABHA <span dir="ltr">{p.abha}</span></>}
                  </p>
                  <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
                    {p.visits.slice(0, 5).map((a) => (
                      <li key={a.id}>
                        <Link href={`/doctor/appointments/${a.id}`} className="flex items-center gap-3 px-3 py-2.5 text-[14px] hover:bg-paper-light">
                          <span className="w-32 shrink-0 text-ink-soft">{fmtWhen(a.start_at, lang, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                          <span className="min-w-0 flex-1 truncate text-ink">{a.reason || '—'}</span>
                          <Status status={a.status} />
                          <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint rtl:-scale-x-100" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={Users}>{t('ps.patients.empty')}</Empty>
          )
        }
      </Load>
    </>
  );
}

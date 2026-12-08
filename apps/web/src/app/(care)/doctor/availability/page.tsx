'use client';

import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Availability } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { Field, FormError, Input, Panel, Select, Title, useAction } from '@/components/care';

export default function DoctorAvailability() {
  const { t } = useT();
  const { me, refresh } = useAuth();
  const [a, setA] = useState<Availability>({ days: [0, 1, 2, 3, 4, 5], start: '09:00', end: '17:00', slot_minutes: 15 });
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();

  useEffect(() => {
    if (me?.doctor?.availability) setA(me.doctor.availability);
  }, [me]);

  async function save() {
    setSaved(false);
    if (await run(() => api('/doctor/availability', { method: 'PUT', body: a }))) {
      setSaved(true);
      refresh();
    }
  }

  return (
    <>
      <Title sub={t('dr.avail.sub')}>{t('dr.avail.title')}</Title>
      <Panel className="max-w-xl">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-semibold">{t('dr.avail.days')}</p>
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                const on = a.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setA({ ...a, days: on ? a.days.filter((x) => x !== d) : [...a.days, d].sort() })}
                    className={clsx('min-w-[56px] rounded-full border px-3 py-2 text-sm font-semibold transition', on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink-soft')}
                  >
                    {t(`day.${d}` as TKey)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('dr.avail.start')}><Input type="time" value={a.start} onChange={(e) => setA({ ...a, start: e.target.value })} dir="ltr" /></Field>
            <Field label={t('dr.avail.end')}><Input type="time" value={a.end} onChange={(e) => setA({ ...a, end: e.target.value })} dir="ltr" /></Field>
          </div>
          <Field label={t('dr.avail.slot')}>
            <Select value={a.slot_minutes} onChange={(e) => setA({ ...a, slot_minutes: Number(e.target.value) })}>
              {[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Field>
          <FormError>{error}</FormError>
          {saved && <Banner>{t('c.saved')}</Banner>}
          <Button icon={Save} onClick={save} disabled={busy}>{t('c.save')}</Button>
        </div>
      </Panel>
    </>
  );
}

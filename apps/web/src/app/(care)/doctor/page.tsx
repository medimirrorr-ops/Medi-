'use client';

import { useState } from 'react';
import { CalendarDays, Check, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Appointment } from '@/lib/api';
import { Button } from '@/components/ui';
import { Empty, FormError, Load, Tabs, Title, istDate, useAction, useApi } from '@/components/care';
import { ApptRow } from '@/components/ApptRow';

export default function DoctorHome() {
  const { t } = useT();
  const { me } = useAuth();
  const [tab, setTab] = useState<'today' | 'requested' | 'confirmed' | 'past'>('today');
  const upcoming = useApi<Appointment[]>('/appointments?scope=upcoming', 15000);
  const past = useApi<Appointment[]>(tab === 'past' ? '/appointments?scope=past' : null);
  const { busy, error, run } = useAction();

  const requested = upcoming.data?.filter((a) => a.status === 'requested') ?? [];
  const confirmed = upcoming.data?.filter((a) => a.status === 'confirmed') ?? [];
  // Today's queue (India time), in token order: the first one is "Now".
  const today = istDate(0);
  const queue = (upcoming.data ?? [])
    .filter((a) => new Date(a.start_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === today)
    .sort((a, b) => (a.token_no ?? 999) - (b.token_no ?? 999) || a.start_at.localeCompare(b.start_at));

  async function setStatus(a: Appointment, status: string) {
    if (await run(() => api(`/appointments/${a.id}/status`, { body: { status } }))) upcoming.reload();
  }

  const list = tab === 'today' ? queue : tab === 'requested' ? requested : tab === 'confirmed' ? confirmed : past.data;
  return (
    <>
      <Title sub={me?.doctor ? `${me.doctor.facility}${me.doctor.city ? `, ${me.doctor.city}` : ''}` : undefined}>{t('ps.queue')}</Title>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'today', label: t('ps.queue'), count: queue.length },
          { key: 'requested', label: t('dr.requests'), count: requested.length },
          { key: 'confirmed', label: t('dr.upcoming'), count: confirmed.length },
          { key: 'past', label: t('dr.past') },
        ]}
      />
      <FormError>{error}</FormError>
      <Load q={tab === 'past' ? past : upcoming}>
        {() =>
          list?.length ? (
            <div className="space-y-3">
              {tab === 'today' && <p className="text-[14px] text-ink-soft">{t('ps.queue.sub')}</p>}
              {list.map((a, i) => (
                <div key={a.id} className={tab === 'today' && i === 0 ? 'rounded-[18px] ring-2 ring-brand ring-offset-2 ring-offset-paper' : undefined} data-testid={tab === 'today' ? 'queue-item' : undefined}>
                {tab === 'today' && i === 0 && <p className="px-1 pb-1 text-[12px] font-bold uppercase tracking-wide text-brand">{t('ps.queue.now')}</p>}
                <ApptRow
                  a={a}
                  forDoctor
                  href={`/doctor/appointments/${a.id}`}
                  actions={
                    a.status === 'requested' && me?.verified ? (
                      <>
                        <Button size="sm" icon={Check} onClick={() => setStatus(a, 'confirmed')} disabled={busy} data-testid="confirm-appt">{t('dr.confirm')}</Button>
                        <Button size="sm" variant="ghost" icon={X} onClick={() => setStatus(a, 'cancelled')} disabled={busy}>{t('dr.decline')}</Button>
                      </>
                    ) : undefined
                  }
                />
                </div>
              ))}
            </div>
          ) : (
            <Empty icon={CalendarDays}>{tab === 'today' ? t('ps.queue.empty') : t('ap.empty')}</Empty>
          )
        }
      </Load>
    </>
  );
}

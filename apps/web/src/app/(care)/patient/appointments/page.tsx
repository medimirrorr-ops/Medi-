'use client';

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Appointment } from '@/lib/api';
import { Empty, Load, Tabs, Title, useApi } from '@/components/care';
import { ApptRow } from '@/components/ApptRow';

export default function PatientAppointments() {
  const { t } = useT();
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const list = useApi<Appointment[]>(`/appointments?scope=${scope}`, 20000);
  return (
    <>
      <Title>{t('nav.appointments')}</Title>
      <Tabs value={scope} onChange={setScope} items={[{ key: 'upcoming', label: t('ap.upcoming') }, { key: 'past', label: t('ap.past') }]} />
      <Load q={list}>
        {(l) => (l.length ? <div className="space-y-3">{l.map((a) => <ApptRow key={a.id} a={a} href={`/patient/appointments/${a.id}`} />)}</div> : <Empty icon={CalendarDays}>{t('ap.empty')}</Empty>)}
      </Load>
    </>
  );
}

'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Building2, CalendarDays, ChevronRight, Navigation, Pill, XCircle } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, mapsUrl, type Appointment } from '@/lib/api';
import { Button } from '@/components/ui';
import { FormError, Load, Panel, Status, Title, fmtWhen, useAction, useApi } from '@/components/care';
import { ChatPanel, ReviewPanel, VideoPanel } from '@/components/VisitExtras';

export default function PatientAppointment() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useT();
  const q = useApi<Appointment>(`/appointments/${id}`, 20000);
  const { busy, error, run } = useAction();

  async function cancel() {
    if (!confirm(t('ap.cancel.confirm'))) return;
    const a = await run(() => api<Appointment>(`/appointments/${id}/status`, { body: { status: 'cancelled' } }));
    if (a) q.reload();
  }

  return (
    <Load q={q}>
      {(a) => {
        const maps = mapsUrl(a.doctor.lat, a.doctor.lng);
        return (
          <div className="space-y-4">
            <Title sub={t(a.mode === 'video' ? 'ap.mode.video' : 'ap.mode.in_person')} action={<Status status={a.status} />}>{a.doctor.name}</Title>
            <VideoPanel a={a} />
            <Panel>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="flex items-center gap-1.5 text-sm text-ink-soft"><CalendarDays className="h-4 w-4" />{t('ap.when')}</dt>
                  <dd className="mt-1 text-lg font-semibold">{fmtWhen(a.start_at, lang)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-sm text-ink-soft"><Building2 className="h-4 w-4" />{t('ap.where')}</dt>
                  <dd className="mt-1 text-lg font-semibold">{a.doctor.facility}{a.doctor.city && `, ${a.doctor.city}`}</dd>
                  {maps && <a href={maps} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand"><Navigation className="h-4 w-4" />{t('c.directions')}</a>}
                </div>
                {a.reason && (
                  <div className="sm:col-span-2">
                    <dt className="text-sm text-ink-soft">{t('ap.reason')}</dt>
                    <dd className="mt-1">{a.reason}</dd>
                  </div>
                )}
              </dl>
              {a.scan && <p className="mt-4 text-sm font-semibold text-brand">{t('ap.scan_shared')}</p>}
            </Panel>
            {!!a.prescriptions?.length && (
              <Panel title={t('ap.rx')}>
                <div className="divide-y divide-line">
                  {a.prescriptions.map((r) => (
                    <Link key={r.id} href={`/patient/prescriptions/${r.id}`} className="flex items-center gap-3 py-3">
                      <Pill className="h-5 w-5 text-brand" />
                      <span className="flex-1 font-medium">{fmtWhen(r.created_at, lang)} · {t('or.medicines', { n: r.items })}</span>
                      <ChevronRight className="h-5 w-5 text-ink-faint rtl:-scale-x-100" />
                    </Link>
                  ))}
                </div>
              </Panel>
            )}
            <ReviewPanel a={a} onDone={q.reload} />
            <ChatPanel a={a} />
            <FormError>{error}</FormError>
            {(a.status === 'requested' || a.status === 'confirmed') && (
              <Button variant="danger" icon={XCircle} onClick={cancel} disabled={busy}>{t('ap.cancel')}</Button>
            )}
          </div>
        );
      }}
    </Load>
  );
}

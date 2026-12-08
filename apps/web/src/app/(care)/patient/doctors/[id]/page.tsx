'use client';

import { JsonLd } from '@/components/marketing/JsonLd';
import clsx from 'clsx';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Building2, CalendarCheck2, CheckCircle2, ImageOff, Lock, Video } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Appointment, type Doctor, type SharedScan } from '@/lib/api';
import { db, openPhoto, type Scan, type Spot } from '@/lib/db';
import { Button, Photo } from '@/components/ui';
import { DoctorCard } from '@/components/DoctorCard';
import { Choice, Field, FormError, Input, Load, Panel, Textarea, fmtDay, fmtTime, fmtWhen, istDate, useAction, useApi } from '@/components/care';

const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0, as the server counts

export default function Book() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useT();
  const { me } = useAuth();
  const router = useRouter();
  const doc = useApi<Doctor>(`/doctors/${id}`);
  const days = Array.from({ length: 14 }, (_, i) => istDate(i));
  const [day, setDay] = useState(days[0]);
  const picked = useRef(false); // the person chose a day themselves
  const slots = useApi<string[]>(`/doctors/${id}/slots?date=${day}`);

  // Late in the evening today may have no times left: open the first day that still has some.
  useEffect(() => {
    let off = false;
    (async () => {
      for (const d of days) {
        const free = await api<string[]>(`/doctors/${id}/slots?date=${d}`).catch(() => null);
        if (off || picked.current || free === null) return;
        if (free.length) return d !== days[0] && setDay(d);
      }
    })();
    return () => {
      off = true;
    };
  }, [id]);
  const [slot, setSlot] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', age: '', reason: '', autoRx: true });
  const [mode, setMode] = useState<'in_person' | 'video'>('in_person');
  const [consent, setConsent] = useState(false);
  const [scans, setScans] = useState<(Scan & { spot?: Spot })[]>([]);
  const [scanId, setScanId] = useState<string | null>(null);
  const [done, setDone] = useState<Appointment | null>(null);
  const { busy, error, setError, run } = useAction();

  useEffect(() => {
    if (me && !form.name) setForm((f) => ({ ...f, name: me.name }));
  }, [me, form.name]);
  useEffect(() => setSlot(null), [day]);
  useEffect(() => {
    (async () => {
      const [list, spots] = await Promise.all([db.scans.orderBy('createdAt').reverse().limit(12).toArray(), db.spots.toArray()]);
      const byId = new Map(spots.map((s) => [s.id, s]));
      setScans(list.map((s) => ({ ...s, spot: byId.get(s.spotId) })));
    })().catch(() => setScans([]));
  }, []);

  // Pick the first day this doctor works on.
  const avail = doc.data?.availability;
  useEffect(() => {
    if (avail?.days?.length) {
      const first = days.find((d) => avail.days.includes(weekday(d)));
      if (first) setDay(first);
    }
  }, [avail]);

  async function submit() {
    if (!slot) return;
    if (!consent) return setError(t('bk.consent.need'));
    const a = await run(async () => {
      let shared: SharedScan | null = null;
      const scan = scans.find((s) => s.id === scanId);
      if (scan?.savedId) shared = { id: scan.savedId } as SharedScan; // already in the patient's health record
      else if (scan) {
        // Consent given by choosing this scan: decrypt on the phone and send only this one photo.
        const fd = new FormData();
        fd.append('file', await openPhoto(scan), 'scan.jpg');
        fd.append('meta', JSON.stringify({
          outcome: scan.outcome, top_class: scan.topClass, probabilities: scan.probabilities, model_version: scan.modelVersion,
          spot_name: scan.spot?.name ?? '', note: scan.note ?? '',
        }));
        shared = await api<SharedScan>('/scans', { form: fd });
      }
      return api<Appointment>('/appointments', {
        body: {
          doctor_id: id, start_at: slot, patient_name: form.name, patient_age: form.age ? Number(form.age) : null,
          reason: form.reason, scan_id: shared?.id ?? null, auto_send_rx: form.autoRx, mode, consent,
        },
      });
    }, { 409: 'bk.slot_taken' });
    if (a) setDone(a);
    else slots.reload();
  }

  if (done)
    return (
      <div className="mx-auto max-w-lg py-10 text-center" data-testid="booked">
        <CheckCircle2 className="mx-auto h-14 w-14 text-low" />
        <h1 className="mt-4 font-display text-3xl">{t('bk.done.title')}</h1>
        <p className="mt-2 text-ink-soft">{t('bk.done.body', { name: done.doctor.name })}</p>
        <p className="mt-4 text-lg font-semibold">{fmtWhen(done.start_at, lang)}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={() => router.push(`/patient/appointments/${done.id}`)}>{t('c.view')}</Button>
          <Button variant="secondary" onClick={() => router.push('/patient')}>{t('nav.find')}</Button>
        </div>
      </div>
    );

  return (
    <Load q={doc}>
      {(d) => (
        <div className="space-y-5">
          {/* The doctor's public profile (same as /doctors/<id>), for search engines and assistive tools */}
          <JsonLd
            data={{
              '@context': 'https://schema.org',
              '@type': 'Physician',
              name: d.name,
              sameAs: `${typeof window === 'undefined' ? '' : window.location.origin}/doctors/${d.id}`,
              medicalSpecialty: d.specialty === 'dermatology' ? 'Dermatologic' : undefined,
              knowsLanguage: d.languages || undefined,
              priceRange: d.fee ? `₹${d.fee}` : 'Free',
              address: { '@type': 'PostalAddress', addressLocality: d.city || undefined, postalCode: d.pincode || undefined, addressCountry: 'IN' },
              geo: d.lat != null && d.lng != null ? { '@type': 'GeoCoordinates', latitude: d.lat, longitude: d.lng } : undefined,
              aggregateRating: d.rating != null && d.reviews > 0 ? { '@type': 'AggregateRating', ratingValue: d.rating, reviewCount: d.reviews, bestRating: 5 } : undefined,
              workLocation: { '@type': 'MedicalOrganization', name: d.facility },
            }}
          />
          <DoctorCard d={d} action={false} />
          {d.bio && <p className="px-1 text-[15px] text-ink-soft">{d.bio}</p>}

          <Panel title={t('bk.day')}>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {days.map((x) => {
                const off = !!avail && !avail.days.includes(weekday(x));
                return (
                  <button
                    key={x}
                    type="button"
                    disabled={off}
                    onClick={() => {
                      picked.current = true;
                      setDay(x);
                    }}
                    className={clsx(
                      'flex min-w-[72px] shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-sm font-semibold transition disabled:opacity-35',
                      day === x ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white hover:border-ink-faint',
                    )}
                    data-testid="day"
                  >
                    {fmtDay(`${x}T06:30:00Z`, lang)}
                  </button>
                );
              })}
            </div>
            <h3 className="mb-2 mt-5 text-sm font-semibold text-ink">{t('bk.time')}</h3>
            <Load q={slots}>
              {(list) =>
                list.length ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                    {list.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSlot(s)}
                        className={clsx(
                          'rounded-xl border py-2.5 text-sm font-semibold transition',
                          slot === s ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white hover:border-brand',
                        )}
                        data-testid="slot"
                      >
                        {fmtTime(s, lang)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[15px] text-ink-soft">{t('bk.no_slots')}</p>
                )
              }
            </Load>
          </Panel>

          <Panel title={t('bk.title')}>
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-sm font-semibold text-ink">{t('bk.mode')}</p>
                <Choice
                  name="mode"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { key: 'in_person', label: t('bk.mode.in_person'), sub: t('bk.mode.in_person.sub'), icon: Building2 },
                    { key: 'video', label: t('bk.mode.video'), sub: t('bk.mode.video.sub'), icon: Video },
                  ]}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <Field label={t('bk.patient')}>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} data-testid="bk-name" />
                </Field>
                <Field label={t('bk.age')}>
                  <Input type="number" min={0} max={120} inputMode="numeric" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} dir="ltr" />
                </Field>
              </div>
              <Field label={t('bk.reason')}>
                <Textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder={t('bk.reason.ph')} maxLength={500} data-testid="bk-reason" />
              </Field>

              <div>
                <p className="text-sm font-semibold text-ink">{t('bk.share')}</p>
                <p className="mt-0.5 flex items-start gap-1.5 text-[13px] text-ink-soft"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t('bk.share.sub')}</p>
                {scans.length ? (
                  <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setScanId(null)}
                      className={clsx('flex w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-xs font-semibold', !scanId ? 'border-brand ring-2 ring-brand/20' : 'border-line-strong')}
                    >
                      <ImageOff className="h-6 w-6 text-ink-faint" />
                      {t('bk.share.none')}
                    </button>
                    {scans.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setScanId(s.id)}
                        className={clsx('w-24 shrink-0 overflow-hidden rounded-xl border text-start', scanId === s.id ? 'border-brand ring-2 ring-brand/20' : 'border-line-strong')}
                        data-testid="share-scan"
                      >
                        <Photo scan={s} className="aspect-square w-full object-cover" />
                        <span className="block truncate px-1.5 py-1 text-[11px] font-medium">{s.spot?.name ?? t(`out.${s.outcome}` as TKey)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-[13px] text-ink-faint">{t('bk.share.empty')}</p>
                )}
              </div>

              <label className="flex items-start gap-3 rounded-xl bg-paper-light p-3 text-[15px]">
                <input type="checkbox" checked={form.autoRx} onChange={(e) => setForm({ ...form, autoRx: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
                {t('bk.auto_rx')}
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-line-strong p-3 text-[15px]">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" data-testid="bk-consent" />
                {t('bk.consent')}
              </label>
              <FormError>{error}</FormError>
              <Button size="lg" full icon={CalendarCheck2} disabled={!slot || busy || form.name.trim().length < 2} onClick={submit} data-testid="bk-submit">
                {t('bk.submit')}
                {slot && ` · ${fmtWhen(slot, lang, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`}
              </Button>
            </div>
          </Panel>
        </div>
      )}
    </Load>
  );
}

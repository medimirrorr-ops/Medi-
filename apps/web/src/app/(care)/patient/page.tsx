'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CalendarClock, ExternalLink, LocateFixed, MapPinned, ScanLine, Search, Video } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import type { Appointment, Doctor } from '@/lib/api';
import { Banner } from '@/components/ui';
import { Empty, Input, Load, Title, fmtWhen, useApi } from '@/components/care';
import { Button } from '@/components/ui';
import { DoctorCard } from '@/components/DoctorCard';

export default function FindDoctor() {
  const { t, lang } = useT();
  const { me } = useAuth();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [skin, setSkin] = useState(false);
  // Sahayak's "Book a skin doctor" button opens /patient?skin=1
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('skin') === '1') setSkin(true);
  }, []);
  // "Use my location": used for this search only, not saved to the profile
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<'idle' | 'busy' | 'ok' | 'denied'>('idle');

  function locate() {
    if (!navigator.geolocation) return setLocState('denied');
    setLocState('busy');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setHere({ lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4) });
        setLocState('ok');
      },
      () => setLocState('denied'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  }

  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);

  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (skin) params.set('specialty', 'dermatology');
  const at = here ?? (me?.lat != null && me?.lng != null ? { lat: me.lat, lng: me.lng } : null);
  if (at) {
    params.set('lat', String(at.lat));
    params.set('lng', String(at.lng));
  }
  const docs = useApi<Doctor[]>(`/doctors?${params}`);
  const appts = useApi<Appointment[]>('/appointments');
  const next = (appts.data ?? [])
    .filter((a) => (a.status === 'confirmed' || a.status === 'requested') && new Date(a.start_at).getTime() > Date.now() - 3600_000)
    .sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
  // Google Maps search for clinics nearby: outside MediMirror, not verified, opened in a new tab
  const mapsQuery = `${skin ? 'dermatologist' : 'doctor'} near ${at ? `${at.lat},${at.lng}` : 'me'}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  return (
    <>
      <Title sub={t('pt.find.sub')}>{t('pt.find.title')}</Title>

      {/* The patient's next visit, with the video call one tap away */}
      <section className="mb-5 rounded-2xl border border-line bg-white p-4 shadow-card" data-testid="next-visit">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><CalendarClock className="h-5 w-5 text-brand" />{t('pt.next.title')}</h2>
        {next ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-ink">{next.doctor.name}</p>
              <p className="text-[14px] text-ink-soft">{fmtWhen(next.start_at, lang)} · {t(next.mode === 'video' ? 'ap.mode.video' : 'ap.mode.in_person')}</p>
            </div>
            <Button href={`/patient/appointments/${next.id}`} size="sm" icon={next.mode === 'video' && next.video_url ? Video : undefined}>
              {next.mode === 'video' && next.video_url ? t('ap.video.join') : t('pt.next.open')}
            </Button>
          </div>
        ) : (
          <p className="mt-1 text-[14px] text-ink-soft">{t('pt.next.none')}</p>
        )}
      </section>

      <Link href="/app" className="mb-5 flex items-center gap-3 rounded-2xl bg-ink p-4 text-white transition hover:bg-ink/90">
        <ScanLine className="h-6 w-6 shrink-0 text-sun" />
        <span className="text-[15px] font-medium">{t('pt.find.scan_cta')}</span>
      </Link>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('pt.find.search')} className="ps-10" aria-label={t('pt.find.search')} data-testid="doctor-search" />
        </div>
        <label className="flex shrink-0 items-center gap-2 text-[15px] font-medium text-ink">
          <input type="checkbox" checked={skin} onChange={(e) => setSkin(e.target.checked)} className="h-5 w-5 accent-brand" />
          {t('pt.find.skin_only')}
        </label>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" icon={LocateFixed} onClick={locate} disabled={locState === 'busy'} data-testid="locate">
          {locState === 'busy' ? t('pt.find.locating') : t('pt.find.locate')}
        </Button>
        {locState === 'ok' && <p className="text-[14px] font-medium text-low" role="status">{t('pt.find.located')}</p>}
        {locState === 'denied' && <p className="text-[14px] font-medium text-unsure" role="status">{t('pt.find.denied')}</p>}
      </div>
      {me && me.lat == null && !here && (
        <div className="mb-4">
          <Banner>
            <Link href="/profile" className="underline underline-offset-2">{t('pt.find.no_location')}</Link>
          </Banner>
        </div>
      )}

      <Load q={docs}>
        {(list) => (list.length ? <div className="space-y-3">{list.map((d) => <DoctorCard key={d.id} d={d} />)}</div> : <Empty>{t('pt.find.empty')}</Empty>)}
      </Load>

      {/* Doctors who are not on MediMirror: a plain Google Maps search, clearly marked as not verified by us */}
      <section className="mt-6 rounded-2xl border border-dashed border-line-strong bg-paper-light p-4" data-testid="maps-search">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><MapPinned className="h-5 w-5 text-brand" />{t('pt.find.maps.title')}</h2>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">{t('pt.find.maps.body')}</p>
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-5 text-[15px] font-semibold text-ink hover:border-ink-faint" data-testid="maps-link">
          {t('pt.find.maps.btn')} <ExternalLink className="h-4 w-4" />
        </a>
      </section>
    </>
  );
}

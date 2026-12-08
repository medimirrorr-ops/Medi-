'use client';

import Link from 'next/link';
import { ArrowRight, Bell, Camera, ChevronRight, ShieldCheck, WifiOff } from 'lucide-react';
import { formatDate, useT } from '@/lib/i18n';
import { RESCAN_DAYS, useSpots } from '@/lib/hooks';
import { Button, Card, OUTCOME_STYLE, OutcomePill, Photo } from '@/components/ui';
import { BodyMap } from '@/components/BodyMap';

export default function HomePage() {
  const { t, lang } = useT();
  const spots = useSpots();
  if (!spots) return <div className="h-64 animate-pulse rounded-2xl bg-white/60" />;

  const scans = spots.flatMap((s) => s.scans.map((sc) => ({ ...sc, spot: s }))).sort((a, b) => b.createdAt - a.createdAt);
  const due = spots.filter((s) => s.outcome && s.daysSince !== undefined && s.daysSince >= RESCAN_DAYS[s.outcome]);
  const attention = spots.filter((s) => s.outcome === 'see_a_doctor_soon').length;

  return (
    <div className="animate-fade-up space-y-6 md:space-y-8">
      <div>
        <p className="text-sm font-medium text-ink-faint">{formatDate(Date.now(), lang, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="mt-1 font-display text-[30px] leading-tight tracking-tight md:text-[40px]">{t('home.hello')}</h1>
      </div>

      {/* Hero CTA */}
      <div className="relative overflow-hidden rounded-3xl bg-brand-deep p-6 text-white shadow-lift md:p-8">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-sun/20 blur-2xl" />
        <div className="absolute -bottom-24 right-24 h-64 w-64 rounded-full bg-brand/60 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-2xl md:text-3xl">{t('home.cta')}</h2>
            <p className="mt-1.5 flex items-center gap-2 text-white/75">
              <WifiOff className="h-4 w-4" /> {t('home.cta.sub')}
            </p>
          </div>
          <Link
            href="/app/scan"
            className="inline-flex h-14 items-center justify-center gap-2.5 rounded-full bg-white px-7 font-semibold text-brand-deep shadow-sm transition hover:bg-paper-light active:translate-y-px"
          >
            <Camera className="h-5 w-5" /> {t('home.cta')}
          </Link>
        </div>
      </div>

      {spots.length === 0 ? (
        <Card className="flex flex-col items-center px-6 py-12 text-center">
          <div className="h-40 w-24 opacity-80">
            <BodyMap side="front" label="" />
          </div>
          <h3 className="mt-6 font-display text-2xl">{t('home.empty.title')}</h3>
          <p className="mt-2 max-w-sm text-ink-soft">{t('home.empty.body')}</p>
          <Button href="/app/scan" className="mt-6" icon={Camera}>
            {t('home.cta')}
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 md:gap-4">
            {[
              { n: spots.length, l: t('home.stats.spots') },
              { n: scans.length, l: t('home.stats.scans') },
              { n: attention, l: t('home.stats.attention'), warn: attention > 0 },
            ].map((s) => (
              <Card key={s.l} className="px-4 py-4 md:px-5">
                <p className={`font-display text-3xl md:text-4xl ${s.warn ? 'text-urgent' : 'text-ink'}`}>{s.n}</p>
                <p className="mt-1 text-[13px] font-medium leading-tight text-ink-soft">{s.l}</p>
              </Card>
            ))}
          </div>

          {due.length > 0 && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-ink-faint">
                <Bell className="h-4 w-4" /> {t('home.due')}
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {due.map((s) => (
                  <Link key={s.id} href={`/app/scan?spot=${s.id}`}>
                    <Card className="flex items-center gap-4 p-3 transition hover:shadow-lift">
                      <Photo scan={s.latest} className="h-14 w-14 shrink-0 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{s.name}</p>
                        <p className="text-sm text-ink-soft">{t('home.due.sub', { days: s.daysSince ?? 0 })}</p>
                      </div>
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-tint text-brand">
                        <Camera className="h-4 w-4" />
                      </span>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-faint">{t('home.recent')}</h2>
              <Link href="/app/spots" className="flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
                {t('home.viewall')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
              </Link>
            </div>
            <Card className="divide-y divide-line overflow-hidden">
              {scans.slice(0, 6).map((sc) => (
                <Link key={sc.id} href={`/app/result/${sc.id}`} className="flex items-center gap-4 p-3 transition hover:bg-paper-light md:p-4">
                  <Photo scan={sc} className="h-14 w-14 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{sc.spot.name}</p>
                    <p className="text-sm text-ink-soft">{formatDate(sc.createdAt, lang)}</p>
                  </div>
                  <OutcomePill outcome={sc.outcome} label={t(`out.${sc.outcome}`)} className="hidden sm:inline-flex" />
                  <span className={`h-2.5 w-2.5 rounded-full sm:hidden ${OUTCOME_STYLE[sc.outcome].dot}`} aria-label={t(`out.${sc.outcome}`)} />
                  <ChevronRight className="h-5 w-5 text-ink-faint rtl:-scale-x-100" />
                </Link>
              ))}
            </Card>
          </section>
        </>
      )}

      <div className="flex items-start gap-3 rounded-2xl border border-brand-soft bg-brand-tint/60 p-4 text-brand-deep">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">{t('home.private')}</p>
          <p className="text-sm opacity-80">{t('home.private.sub')}</p>
        </div>
      </div>
    </div>
  );
}

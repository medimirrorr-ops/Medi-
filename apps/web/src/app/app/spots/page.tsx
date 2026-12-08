'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, ChevronRight } from 'lucide-react';
import { formatDate, useT } from '@/lib/i18n';
import { useSpots } from '@/lib/hooks';
import { BodyMap } from '@/components/BodyMap';
import { Button, Card, OutcomePill, PageHeader, Photo } from '@/components/ui';

export default function SpotsPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const spots = useSpots();
  const [hover, setHover] = useState<string | null>(null);
  if (!spots) return <div className="h-96 animate-pulse rounded-3xl bg-white/60" />;

  return (
    <div className="animate-fade-up">
      <PageHeader title={t('spots.title')} sub={t('spots.sub')} action={<Button href="/app/scan" icon={Camera}>{t('home.cta')}</Button>} />
      {spots.length === 0 ? (
        <Card className="p-10 text-center text-ink-soft">{t('spots.empty')}</Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <Card className="flex justify-center gap-2 p-5 lg:sticky lg:top-10 lg:self-start">
            {(['front', 'back'] as const).map((side) => (
              <div key={side} className="flex flex-col items-center">
                <div className="h-[300px] w-[130px]">
                  <BodyMap
                    side={side}
                    label={t(side === 'front' ? 'scan.where.front' : 'scan.where.back')}
                    dots={spots.filter((s) => s.side === side).map((s) => ({ id: s.id, x: s.x, y: s.y, outcome: s.outcome, active: hover === s.id, label: s.name }))}
                    onDot={(id) => router.push(`/app/spots/${id}`)}
                  />
                </div>
                <span className="mt-2 text-xs font-semibold uppercase tracking-wider text-ink-faint">{t(side === 'front' ? 'scan.where.front' : 'scan.where.back')}</span>
              </div>
            ))}
          </Card>
          <div className="grid gap-3 sm:grid-cols-2">
            {spots.map((s) => (
              <Link key={s.id} href={`/app/spots/${s.id}`} onMouseEnter={() => setHover(s.id)} onMouseLeave={() => setHover(null)}>
                <Card className={clsx('group overflow-hidden transition hover:shadow-lift', hover === s.id && 'ring-2 ring-brand/30')}>
                  <div className="relative">
                    <Photo scan={s.latest} className="aspect-[16/10] w-full" />
                    {s.outcome && <OutcomePill outcome={s.outcome} label={t(`out.${s.outcome}`)} className="absolute left-3 top-3 shadow-sm" />}
                  </div>
                  <div className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="text-sm text-ink-soft">
                        {t('spots.scans', { n: s.scans.length })} · {t('spots.since', { date: formatDate(s.createdAt, lang) })}
                      </p>
                    </div>
                    <ChevronRight className="h-5 w-5 text-ink-faint transition group-hover:translate-x-0.5 rtl:-scale-x-100" />
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, BellPlus, Camera, Ruler, Trash2 } from 'lucide-react';
import { db, deleteSpot } from '@/lib/db';
import { formatDate, useT } from '@/lib/i18n';
import { RESCAN_DAYS, useLive } from '@/lib/hooks';
import { download, reminderIcs } from '@/lib/ics';
import { Banner, Button, Card, OUTCOME_STYLE, OutcomePill, Photo } from '@/components/ui';

export default function SpotPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useT();
  const router = useRouter();
  const data = useLive(async () => {
    const spot = await db.spots.get(id);
    const scans = await db.scans.where('spotId').equals(id).sortBy('createdAt');
    return { spot, scans };
  }, [id]);
  const [pair, setPair] = useState<[string | null, string | null]>([null, null]);

  useEffect(() => {
    if (data?.scans.length && !pair[0]) {
      const s = data.scans;
      setPair([s[0].id, s.length > 1 ? s[s.length - 1].id : null]);
    }
  }, [data, pair]);

  if (!data) return <div className="h-96 animate-pulse rounded-3xl bg-white/60" />;
  const { spot, scans } = data;
  if (!spot) return <Banner tone="warn">{t('out.notfound')}</Banner>;

  const newestFirst = [...scans].reverse();
  const measured = scans.filter((s) => s.sizeMm != null);
  const growth = measured.length > 1 ? measured[measured.length - 1].sizeMm! - measured[0].sizeMm! : null;
  const [a, b] = pair.map((pid) => scans.find((s) => s.id === pid));

  function toggle(pid: string) {
    setPair(([x, y]) => (x === pid ? [y, null] : y === pid ? [x, null] : x == null ? [pid, y] : [x, pid]));
  }

  function remind() {
    const last = scans[scans.length - 1];
    const due = new Date((last?.createdAt ?? Date.now()) + (last ? RESCAN_DAYS[last.outcome] : 0) * 86_400_000);
    const tomorrow = new Date(Date.now() + 86_400_000);
    const date = due < tomorrow ? tomorrow : due;
    const ics = reminderIcs({ id: spot!.id, title: t('spot.remind.title', { name: spot!.name }), body: t('spot.remind.body'), date });
    download(ics, `medimirror-rescan-${date.toISOString().slice(0, 10)}.ics`);
  }

  async function remove() {
    if (!confirm(t('spot.delete.confirm'))) return;
    await deleteSpot(spot!.id);
    router.push('/app/spots');
  }

  return (
    <div className="animate-fade-up">
      <Link href="/app/spots" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t('spots.title')}
      </Link>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[30px] leading-tight tracking-tight md:text-4xl">{spot.name}</h1>
          <p className="mt-1 text-ink-soft">{t('spots.since', { date: formatDate(spot.createdAt, lang) })} · {t('spots.scans', { n: scans.length })}</p>
          {growth != null && growth > 0 && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-monitor-bg px-3 py-1 text-sm font-semibold text-monitor">
              <Ruler className="h-4 w-4" /> {t('spot.growth', { mm: growth.toFixed(1) })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" icon={BellPlus} onClick={remind} data-testid="remind">
            {t('spot.remind')}
          </Button>
          <Button href={`/app/scan?spot=${spot.id}`} icon={Camera}>
            {t('spot.rescan')}
          </Button>
        </div>
      </div>

      {/* Compare */}
      {scans.length > 1 && (
        <section className="mb-10">
          <h2 className="font-display text-2xl">{t('spot.compare')}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t('spot.compare.sub')}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 md:gap-5">
            {[a, b].map((s, i) => (
              <Card key={i} className="overflow-hidden">
                {s ? (
                  <>
                    <Photo scan={s} className="aspect-square w-full" />
                    <div className="space-y-1.5 p-3 md:p-4">
                      <p className="text-sm font-semibold">{formatDate(s.createdAt, lang)}</p>
                      <OutcomePill outcome={s.outcome} label={t(`out.${s.outcome}`)} />
                      {s.sizeMm != null && <p className="text-sm text-ink-soft">{s.sizeMm} mm</p>}
                    </div>
                  </>
                ) : (
                  <div className="flex aspect-square items-center justify-center p-4 text-center text-sm text-ink-faint">{t('spot.compare.sub')}</div>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Timeline */}
      <section>
        <h2 className="font-display text-2xl">{t('spot.timeline')}</h2>
        <ol className="relative mt-5 space-y-4 before:absolute before:bottom-4 before:start-[19px] before:top-4 before:w-0.5 before:bg-line">
          {newestFirst.map((s) => {
            const st = OUTCOME_STYLE[s.outcome];
            const selected = pair.includes(s.id);
            return (
              <li key={s.id} className="relative flex gap-4">
                <span className={clsx('relative z-10 mt-5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4 ring-paper', st.bg)}>
                  <span className={clsx('h-3 w-3 rounded-full', st.dot)} />
                </span>
                <Card className={clsx('flex flex-1 items-center gap-4 p-3 transition', selected && 'ring-2 ring-brand')}>
                  <Link href={`/app/result/${s.id}`} className="shrink-0">
                    <Photo scan={s} className="h-20 w-20 rounded-xl" />
                  </Link>
                  <Link href={`/app/result/${s.id}`} className="min-w-0 flex-1">
                    <p className="font-semibold">{formatDate(s.createdAt, lang)}</p>
                    <OutcomePill outcome={s.outcome} label={t(`out.${s.outcome}`)} className="mt-1" />
                    {s.note && <p className="mt-1.5 truncate text-sm text-ink-soft">“{s.note}”</p>}
                  </Link>
                  {scans.length > 1 && (
                    <label className="flex cursor-pointer flex-col items-center gap-1 px-2 text-[11px] font-semibold uppercase text-ink-faint">
                      <input type="checkbox" checked={selected} onChange={() => toggle(s.id)} className="h-5 w-5 accent-brand" />
                      {t('spot.compare')}
                    </label>
                  )}
                </Card>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="mt-12 border-t border-line pt-6">
        <Button variant="danger" icon={Trash2} onClick={remove}>
          {t('spot.delete')}
        </Button>
      </div>
    </div>
  );
}

'use client';

import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { Printer, Share2 } from 'lucide-react';
import { en } from '@/i18n/en';
import { localeInfo } from '@/i18n/config';
import { formatDate, interpolate, useT, type TKey } from '@/lib/i18n';
import { useSpots } from '@/lib/hooks';
import { Button, Card, Logo, OutcomePill, PageHeader, Photo } from '@/components/ui';

export default function ReportPage() {
  const { t: tUi, lang: uiLang } = useT();
  const spots = useSpots();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  // Doctors may not read the patient's language: the report itself can be switched to English.
  const [doctorEn, setDoctorEn] = useState(false);
  const lang = doctorEn ? 'en' : uiLang;
  const t = doctorEn ? (k: TKey, v?: Record<string, string | number>) => interpolate(en[k], v) : tUi;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (spots && chosen.size === 0) {
      const urgent = spots.filter((s) => s.outcome === 'see_a_doctor_soon' || s.outcome === 'monitor').map((s) => s.id);
      setChosen(new Set(urgent.length ? urgent : spots.slice(0, 3).map((s) => s.id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spots]);

  if (!spots) return <div className="h-96 animate-pulse rounded-3xl bg-white/60" />;
  if (spots.length === 0)
    return (
      <div>
        <PageHeader title={t('report.title')} sub={t('report.sub')} />
        <Card className="p-10 text-center text-ink-soft">{t('report.empty')}</Card>
      </div>
    );

  const included = spots.filter((s) => chosen.has(s.id));

  async function share() {
    const lines = [t('report.share.head', { date: formatDate(Date.now(), lang) })];
    for (const s of included)
      if (s.latest) lines.push(t('report.share.line', { name: s.name, outcome: t(`out.${s.latest.outcome}` as TKey), date: formatDate(s.latest.createdAt, lang) }));
    const text = lines.join(String.fromCharCode(10));
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 4000);
  }

  return (
    <div className="animate-fade-up">
      <div className="print:hidden">
        <PageHeader
          title={tUi('report.title')}
          sub={tUi('report.sub')}
          action={
            <div className="flex flex-wrap gap-2.5">
              <Button variant="secondary" icon={Share2} onClick={share} disabled={included.length === 0} data-testid="share">
                {tUi('report.share')}
              </Button>
              <Button icon={Printer} onClick={() => window.print()} disabled={included.length === 0}>
                {tUi('report.print')}
              </Button>
            </div>
          }
        />
        <p className="-mt-3 mb-6 text-sm text-ink-faint">{copied ? tUi('report.share.copied') : tUi('report.share.note')}</p>
        {uiLang !== 'en' && (
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold uppercase tracking-wider text-ink-faint">{tUi('set.lang')}</span>
            <div className="flex rounded-full border border-line bg-white p-1 text-sm font-semibold">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  onClick={() => setDoctorEn(v)}
                  aria-pressed={doctorEn === v}
                  className={clsx('rounded-full px-4 py-1.5 transition', doctorEn === v ? 'bg-ink text-white' : 'text-ink-soft')}
                >
                  {v ? 'English' : localeInfo(uiLang).name}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-faint">{tUi('report.choose')}</p>
        <div className="mb-8 flex flex-wrap gap-2">
          {spots.map((s) => (
            <button
              key={s.id}
              onClick={() => setChosen((c) => {
                const n = new Set(c);
                n.has(s.id) ? n.delete(s.id) : n.add(s.id);
                return n;
              })}
              aria-pressed={chosen.has(s.id)}
              className={clsx(
                'rounded-full border px-4 py-2 text-sm font-semibold transition',
                chosen.has(s.id) ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white text-ink-soft hover:text-ink',
              )}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {/* The printable sheet */}
      <article lang={lang} dir={localeInfo(lang).dir} className="mx-auto max-w-[800px] rounded-2xl border border-line bg-white p-6 shadow-card md:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between border-b border-line pb-5">
          <div>
            <Logo />
            <h2 className="mt-3 font-display text-2xl">{t('report.title')}</h2>
          </div>
          <p className="text-end text-sm text-ink-soft">
            {t('report.generated')}
            <br />
            <span className="font-semibold text-ink">{formatDate(Date.now(), lang)}</span>
          </p>
        </header>

        <div className="divide-y divide-line">
          {included.map((s) => {
            const latest = s.scans[0];
            const history = s.scans.slice(0, 4).reverse();
            return (
              <section key={s.id} className="break-inside-avoid py-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold">{s.name}</h3>
                  {latest && <OutcomePill outcome={latest.outcome} label={t(`out.${latest.outcome}`)} />}
                </div>
                <div className="mt-4 grid grid-cols-4 gap-3">
                  {history.map((sc) => (
                    <figure key={sc.id}>
                      <Photo scan={sc} className="aspect-square w-full rounded-lg border border-line" />
                      <figcaption className="mt-1 text-[11px] leading-tight text-ink-soft">
                        {formatDate(sc.createdAt, lang)}
                        {sc.sizeMm != null && <> · {sc.sizeMm} mm</>}
                      </figcaption>
                    </figure>
                  ))}
                </div>
                {latest && (
                  <dl className="mt-4 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                    <div className="flex gap-2">
                      <dt className="text-ink-soft">{t('out.closest')}:</dt>
                      <dd className="font-medium">{latest.outcome === 'cant_tell' ? '—' : t(`cls.${latest.topClass}` as TKey)}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="text-ink-soft">{t('report.model')}:</dt>
                      <dd className="font-medium">{latest.modelVersion}</dd>
                    </div>
                    <div className="flex gap-2 sm:col-span-2">
                      <dt className="text-ink-soft">{t('scan.details.bleeding')}</dt>
                      <dd className="font-medium">{latest.symptoms.bleeding ? t('yes') : t('no')}</dd>
                    </div>
                    <div className="flex gap-2 sm:col-span-2">
                      <dt className="text-ink-soft">{t('scan.details.changed')}</dt>
                      <dd className="font-medium">{latest.symptoms.changed ? t('yes') : t('no')}</dd>
                    </div>
                    <div className="flex gap-2 sm:col-span-2">
                      <dt className="text-ink-soft">{t('scan.details.itching')}</dt>
                      <dd className="font-medium">{latest.symptoms.itching ? t('yes') : t('no')}</dd>
                    </div>
                    {s.scans.some((x) => x.note) && (
                      <div className="sm:col-span-2">
                        <dt className="text-ink-soft">{t('report.patientnote')}:</dt>
                        <dd className="mt-0.5">{s.scans.filter((x) => x.note).map((x) => `${formatDate(x.createdAt, lang)}: ${x.note}`).join(' · ')}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </section>
            );
          })}
        </div>

        <footer className="border-t border-line pt-4 text-[12px] leading-relaxed text-ink-soft">
          {t('out.disclaimer')} {t('out.probs.note')}
        </footer>
      </article>
    </div>
  );
}

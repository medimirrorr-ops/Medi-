import { JsonLd } from './JsonLd';
import { conditionLd, simplePageLd } from './schema';
// ABCDE guide and condition pages, rendered on the server in every language.
import Link from 'next/link';
import { ArrowLeft, Camera, Eye, Stethoscope, Search } from 'lucide-react';
import { localePath, type Lang } from '@/i18n/config';
import { getT } from '@/i18n/server';
import type { Key } from '@/i18n/en';
import { CONDITIONS, GROUP_STYLE, type ConditionId } from './conditions';
import { appHref, LangRoot, MarketingFooter, MarketingHeader } from './Chrome';

// Last content review. Update together with docs/CONTENT_REVIEW.md when a clinician signs off.
export const CONTENT_UPDATED = '2026-12-08';

function Shape({ l }: { l: string }) {
  const common = { className: 'h-20 w-20 shrink-0', viewBox: '0 0 80 80', 'aria-hidden': true } as const;
  if (l === 'A') return <svg {...common}><path d="M40 12c16 0 26 12 24 28-2 18-18 28-30 26C18 64 22 50 16 40 10 28 24 12 40 12Z" fill="#6b4434" /></svg>;
  if (l === 'B') return <svg {...common}><path d="M40 10l6 8 10-4 2 10 10 4-6 9 6 9-10 4-2 10-10-4-6 8-6-8-10 4-2-10-10-4 6-9-6-9 10-4 2-10 10 4Z" fill="#6b4434" /></svg>;
  if (l === 'C') return <svg {...common}><circle cx="40" cy="40" r="26" fill="#8a5a3c" /><circle cx="33" cy="34" r="11" fill="#2f1d16" /><circle cx="50" cy="47" r="8" fill="#a3382a" /><circle cx="46" cy="30" r="5" fill="#d9c7b8" /></svg>;
  if (l === 'D') return <svg {...common}><circle cx="40" cy="40" r="28" fill="#6b4434" /><path d="M12 72h56" stroke="#18211f" strokeWidth="2" /><path d="M12 68v8M68 68v8" stroke="#18211f" strokeWidth="2" /></svg>;
  return <svg {...common}><circle cx="28" cy="40" r="12" fill="#6b4434" opacity=".5" /><path d="M42 40h6" stroke="#18211f" strokeWidth="2" /><path d="M46 36l4 4-4 4" fill="none" stroke="#18211f" strokeWidth="2" /><path d="M62 22c10 4 14 14 10 24-4 12-16 14-22 10-6-6 0-10-2-18-2-10 6-20 14-16Z" fill="#6b4434" /></svg>;
}

function Back({ lang, href, label }: { lang: Lang; href: string; label: string }) {
  return (
    <Link href={localePath(lang, href)} className="-my-2 inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
      <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {label}
    </Link>
  );
}

function TrackCta({ lang, title }: { lang: Lang; title: string }) {
  const t = getT(lang);
  return (
    <div className="mt-10 rounded-3xl bg-brand-deep p-7 text-white">
      <p className="font-display text-2xl">{title}</p>
      <Link href={appHref(lang, '/app/scan')} className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-ink">
        <Camera className="h-5 w-5" /> {t('abcde.cta')}
      </Link>
    </div>
  );
}

function Fine({ lang }: { lang: Lang }) {
  const t = getT(lang);
  return (
    <p className="mt-8 text-sm text-ink-faint">
      {t('edu.fine')} <time dateTime={CONTENT_UPDATED}>{CONTENT_UPDATED}</time>
    </p>
  );
}

export function Abcde({ lang }: { lang: Lang }) {
  const t = getT(lang);
  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path="/learn/abcde" anchors={false} />
      <JsonLd data={simplePageLd(lang, '/learn/abcde', 'abcde.title', 'abcde.meta')} />
      <main className="mx-auto max-w-3xl px-5 py-12 md:py-16">
        <Back lang={lang} href="" label="MediMirror" />
        <h1 className="mt-6 font-display text-4xl tracking-tight md:text-5xl">{t('abcde.title')}</h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t('abcde.intro')}</p>
        <ol className="mt-10 space-y-4">
          {(['A', 'B', 'C', 'D', 'E'] as const).map((l) => (
            <li key={l} className="flex items-center gap-5 rounded-3xl border border-line bg-white p-5 shadow-card">
              <Shape l={l} />
              <div>
                <p className="font-display text-2xl">
                  <span className="text-brand" lang="en">{l}</span> · {t(`abcde.${l}.t` as Key)}
                </p>
                <p className="mt-1 leading-relaxed text-ink-soft">{t(`abcde.${l}.d` as Key)}</p>
              </div>
            </li>
          ))}
        </ol>
        <TrackCta lang={lang} title={t('abcde.cta.title')} />
        <Fine lang={lang} />
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

export function ConditionsIndex({ lang }: { lang: Lang }) {
  const t = getT(lang);
  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path="/conditions" anchors={false} />
      <JsonLd data={simplePageLd(lang, '/conditions', 'cond.title', 'cond.meta', 'CollectionPage')} />
      <main className="mx-auto max-w-4xl px-5 py-12 md:py-16">
        <Back lang={lang} href="" label="MediMirror" />
        <h1 className="mt-6 font-display text-4xl tracking-tight md:text-5xl">{t('cond.title')}</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">{t('cond.sub')}</p>
        {(['urgent', 'monitor', 'low'] as const).map((g) => (
          <section key={g} className="mt-10">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-ink-faint">
              <span className={`h-2.5 w-2.5 rounded-full ${GROUP_STYLE[g].dot}`} /> {t(`cond.group.${g}` as Key)}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {CONDITIONS.filter((c) => c.group === g).map((c) => (
                <Link
                  key={c.id}
                  href={localePath(lang, `/conditions/${c.id}`)}
                  className="rounded-2xl border border-line bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-card"
                >
                  <p className="text-lg font-bold">{t(`cls.${c.id}` as Key)}</p>
                  <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-ink-soft">{t(`cond.${c.id}.what` as Key)}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
        <Fine lang={lang} />
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

export function ConditionPage({ lang, id }: { lang: Lang; id: ConditionId }) {
  const t = getT(lang);
  const c = CONDITIONS.find((x) => x.id === id)!;
  const st = GROUP_STYLE[c.group];
  const blocks = [
    { icon: Search, title: t('cond.what'), body: t(`cond.${id}.what` as Key) },
    { icon: Eye, title: t('cond.looks'), body: t(`cond.${id}.looks` as Key) },
    { icon: Stethoscope, title: t('cond.when'), body: t(`cond.${id}.when` as Key) },
  ];
  const others = CONDITIONS.filter((x) => x.id !== id);
  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path={`/conditions/${id}`} anchors={false} />
      <JsonLd data={conditionLd(lang, id)} />
      <main className="mx-auto max-w-3xl px-5 py-12 md:py-16">
        <Back lang={lang} href="/conditions" label={t('cond.back')} />
        <span className={`mt-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${st.pill}`}>
          <span className={`h-2 w-2 rounded-full ${st.dot}`} /> {t(`cond.group.${c.group}` as Key)}
        </span>
        <h1 className="mt-4 font-display text-4xl tracking-tight md:text-5xl">{t(`cls.${id}` as Key)}</h1>
        <div className="mt-8 space-y-4">
          {blocks.map(({ icon: Icon, title, body }) => (
            <section key={title} className="rounded-3xl border border-line bg-white p-6 shadow-card">
              <h2 className="flex items-center gap-2.5 text-lg font-bold">
                <Icon className="h-5 w-5 text-brand" /> {title}
              </h2>
              <p className="mt-2 leading-relaxed text-ink-soft">{body}</p>
            </section>
          ))}
          <section className={`rounded-3xl border p-6 ${st.card}`}>
            <h2 className="text-lg font-bold">{t('cond.app')}</h2>
            <p className="mt-2 leading-relaxed text-ink">{t(`cond.app.${c.group}` as Key)}</p>
          </section>
        </div>
        <TrackCta lang={lang} title={t('abcde.cta.title')} />
        <nav className="mt-10 flex flex-wrap gap-2">
          {others.map((o) => (
            <Link key={o.id} href={localePath(lang, `/conditions/${o.id}`)} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-soft hover:text-ink">
              {t(`cls.${o.id}` as Key)}
            </Link>
          ))}
        </nav>
        <Fine lang={lang} />
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

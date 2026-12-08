// Website pages: About, How it works, FAQs and Support. Server-rendered in every language, each with its own
// schema.org type (AboutPage, HowTo, FAQPage, ContactPage) and breadcrumbs.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Bike, CheckCircle2, HeartHandshake, Mail, ScanLine, ShieldCheck, Siren, Stethoscope, Store, Target, UserRound, XCircle } from 'lucide-react';
import type { Key } from '@/i18n/en';
import { LOCALES, localeInfo, localePath, type Lang } from '@/i18n/config';
import { BASE_URL, getT, metaFor } from '@/i18n/server';
import { JsonLd } from './JsonLd';
import { breadcrumbs } from './schema';
import { LangRoot, MarketingFooter, MarketingHeader } from './Chrome';
import { FaqSearch, SupportForm } from './SiteForms';

const N = LOCALES.length;
const ORG = { '@id': `${BASE_URL}/#org` };
const pageUrl = (lang: Lang, path: string) => `${BASE_URL}${localePath(lang, path)}`;

export const SITE_PAGES = {
  about: { path: '/about', title: 'h.about', desc: 'ab.lead' },
  how: { path: '/how-it-works', title: 'hw.title', desc: 'hw.lead' },
  faq: { path: '/faq', title: 'fq.title', desc: 'fq.lead' },
  support: { path: '/support', title: 'sp.title', desc: 'sp.lead' },
} as const satisfies Record<string, { path: string; title: Key; desc: Key }>;
export type SitePage = keyof typeof SITE_PAGES;

export function sitePageMeta(lang: Lang, page: SitePage) {
  const t = getT(lang);
  const p = SITE_PAGES[page];
  return metaFor(lang, p.path, t(p.title), t(p.desc, { n: N }));
}

function Shell({ lang, page, children, ld }: { lang: Lang; page: SitePage; children: ReactNode; ld: object }) {
  const t = getT(lang);
  const p = SITE_PAGES[page];
  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path={p.path} />
      <JsonLd data={{ '@context': 'https://schema.org', '@graph': [ld, breadcrumbs(lang, [{ name: t(p.title), path: p.path }])] }} />
      <main>
        <section className="border-b border-line bg-[linear-gradient(180deg,#fff_0%,#F4F1EA_100%)]">
          <div className="mx-auto max-w-6xl px-5 py-12 md:py-16">
            <nav aria-label="breadcrumb" className="text-[13px] text-ink-faint">
              <Link href={localePath(lang)} className="-my-2 inline-flex min-h-[40px] min-w-[40px] items-center hover:text-ink">{t('h.home')}</Link> <span aria-hidden>/</span> <span className="text-ink-soft">{t(p.title)}</span>
            </nav>
            <h1 className="mt-3 font-display text-[40px] leading-tight tracking-tight text-ink md:text-[54px]">{t(p.title)}</h1>
            <p className="mt-4 max-w-3xl text-lg leading-relaxed text-ink-soft md:text-xl">{t(p.desc, { n: N })}</p>
          </div>
        </section>
        {children}
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

const webPage = (lang: Lang, page: SitePage, type: string, extra: object = {}) => {
  const t = getT(lang);
  const p = SITE_PAGES[page];
  return { '@type': type, url: pageUrl(lang, p.path), name: t(p.title), description: t(p.desc, { n: N }), inLanguage: localeInfo(lang).code, publisher: ORG, ...extra };
};

export function AboutPage({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const blocks = [
    { icon: Target, title: t('ab.mission.t'), body: t('ab.mission.d') },
    { icon: HeartHandshake, title: t('ab.what.t'), body: t('ab.what.d') },
    { icon: ShieldCheck, title: t('ab.how.t'), body: t('ab.how.d') },
  ];
  return (
    <Shell lang={lang} page="about" ld={webPage(lang, 'about', 'AboutPage', { about: ORG })}>
      <section className="mx-auto grid max-w-6xl gap-5 px-5 py-14 md:grid-cols-3">
        {blocks.map(({ icon: Icon, title, body }) => (
          <div key={title} className="rounded-3xl border border-line bg-white p-7 shadow-card">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Icon className="h-6 w-6" /></span>
            <h2 className="mt-5 text-xl font-bold text-ink">{title}</h2>
            <p className="mt-2 leading-relaxed text-ink-soft">{body}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto grid max-w-6xl gap-5 px-5 pb-16 md:grid-cols-[1.4fr_1fr]">
        <div className="rounded-3xl bg-brand-deep p-8 text-white">
          <h2 className="font-display text-3xl">{t('ab.values.t')}</h2>
          <ul className="mt-5 space-y-3">
            {t('ab.values', { n: N }).split('|').map((v) => <li key={v} className="flex gap-3 text-white/90"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-sun" />{v}</li>)}
          </ul>
        </div>
        <div className="rounded-3xl border border-urgent-line bg-urgent-bg/60 p-8">
          <h2 className="flex items-center gap-2 font-display text-3xl text-ink"><XCircle className="h-7 w-7 text-urgent" />{t('ab.not.t')}</h2>
          <p className="mt-4 leading-relaxed text-ink">{t('ab.not.d')}</p>
        </div>
      </section>
    </Shell>
  );
}

const ROLE_STEPS = [
  { key: 'patient', steps: 'hw.patient', icon: UserRound, label: 'role.patient' },
  { key: 'doctor', steps: 'hw.doctor', icon: Stethoscope, label: 'role.doctor' },
  { key: 'shop', steps: 'hw.shop', icon: Store, label: 'role.shop' },
  { key: 'partner', steps: 'hw.partner', icon: Bike, label: 'role.partner' },
] as const;

export function HowPage({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const q = lang === 'en' ? '' : `?lang=${lang}`;
  const howTo = {
    '@type': 'HowTo',
    name: t('hw.skin.t'),
    inLanguage: localeInfo(lang).code,
    step: t('hw.skin').split('|').map((s, i) => ({ '@type': 'HowToStep', position: i + 1, text: s })),
  };
  return (
    <Shell lang={lang} page="how" ld={{ ...webPage(lang, 'how', 'WebPage'), mainEntity: howTo }}>
      <section className="mx-auto max-w-6xl px-5 py-14">
        <div className="grid gap-5 md:grid-cols-2">
          {ROLE_STEPS.map(({ key, steps, icon: Icon, label }) => (
            <div key={key} id={key} className="scroll-mt-28 rounded-3xl border border-line bg-white p-7 shadow-card">
              <h2 className="flex items-center gap-3 text-xl font-bold text-ink">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Icon className="h-5 w-5" /></span>
                {t(label)}
              </h2>
              <ol className="mt-5 space-y-3">
                {t(steps).split('|').map((s, i) => (
                  <li key={s} className="flex gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sun/30 text-[13px] font-bold text-ink">{i + 1}</span>
                    <span className="pt-0.5 leading-snug text-ink">{s}</span>
                  </li>
                ))}
              </ol>
              <Link href={key === 'patient' ? `/signup${q}` : localePath(lang, `/for/${key === 'shop' ? 'shops' : key + 's'}`)} className="mt-6 inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
                {key === 'patient' ? t('hm.cta.register') : t('for.join')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
              </Link>
            </div>
          ))}
        </div>
      </section>
      <section id="skin" className="scroll-mt-28 bg-white py-14">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="flex items-center gap-3 font-display text-[34px] tracking-tight text-ink md:text-[44px]"><ScanLine className="h-9 w-9 text-brand" />{t('hw.skin.t')}</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {t('hw.skin').split('|').map((s, i) => (
              <li key={s} className="rounded-3xl border border-line bg-paper-light p-6">
                <span className="font-display text-3xl text-brand">{String(i + 1).padStart(2, '0')}</span>
                <p className="mt-3 leading-relaxed text-ink">{s}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 rounded-2xl border border-monitor-line bg-monitor-bg p-5 leading-relaxed text-ink">{t('hw.skin.note')}</p>
        </div>
      </section>
    </Shell>
  );
}

export const FAQ_CATS = [
  { id: 'general', n: 5 },
  { id: 'account', n: 4 },
  { id: 'consult', n: 6 },
  { id: 'medicines', n: 4 },
  { id: 'skin', n: 5 },
  { id: 'privacy', n: 2 },
  { id: 'doctors', n: 3 },
  { id: 'shops', n: 2 },
  { id: 'partners', n: 2 },
] as const;

export function faqItems(lang: Lang) {
  const t = getT(lang);
  return FAQ_CATS.map((c) => ({
    id: c.id,
    title: t(`fq.cat.${c.id}` as Key),
    items: Array.from({ length: c.n }, (_, i) => ({ q: t(`fq.${c.id}.${i + 1}q` as Key), a: t(`fq.${c.id}.${i + 1}a` as Key, { n: N }) })),
  }));
}

export function FaqPage({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const cats = faqItems(lang);
  const ld = {
    ...webPage(lang, 'faq', 'FAQPage'),
    mainEntity: cats.flatMap((c) => c.items.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } }))),
  };
  return (
    <Shell lang={lang} page="faq" ld={ld}>
      <section className="mx-auto max-w-4xl px-5 py-12">
        <FaqSearch cats={cats} labels={{ search: t('fq.search'), none: t('fq.none') }} />
        <p className="mt-10 rounded-2xl bg-white p-5 text-ink-soft shadow-card">
          {t('fq.none').split('.')[0]}. <Link href={localePath(lang, '/support')} className="font-semibold text-brand underline">{t('h.support')}</Link>
        </p>
      </section>
    </Shell>
  );
}

export function SupportPage({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const ld = webPage(lang, 'support', 'ContactPage', {
    mainEntity: { ...ORG, '@type': 'Organization', name: 'MediMirror', contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', url: pageUrl(lang, '/support'), areaServed: 'IN', availableLanguage: LOCALES.map((l) => l.english) } },
  });
  return (
    <Shell lang={lang} page="support" ld={ld}>
      <section className="mx-auto grid max-w-6xl gap-6 px-5 py-12 md:grid-cols-[1.5fr_1fr]">
        <div className="rounded-3xl border border-line bg-white p-6 shadow-card md:p-8">
          <h2 className="font-display text-2xl text-ink">{t('sp.form.t')}</h2>
          <SupportForm
            labels={{
              name: t('sp.name'), contact: t('sp.contact'), contactHint: t('sp.contact.hint'), category: t('sp.category'), categories: t('sp.categories'),
              message: t('sp.message'), messageHint: t('sp.message.hint'), send: t('sp.send'), done: t('sp.done'), error: t('sp.error'),
            }}
          />
        </div>
        <aside className="space-y-5">
          <div className="rounded-3xl border border-urgent-line bg-urgent-bg p-6">
            <h2 className="flex items-center gap-2 font-semibold text-urgent"><Siren className="h-5 w-5" />{t('sp.urgent.t')}</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink">{t('sp.urgent.d')}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="tel:108" className="inline-flex h-11 items-center rounded-full bg-urgent px-5 font-semibold text-white">108</a>
              <a href="tel:112" className="inline-flex h-11 items-center rounded-full border border-urgent-line bg-white px-5 font-semibold text-urgent">112</a>
              <a href="tel:14416" className="inline-flex h-11 items-center rounded-full border border-urgent-line bg-white px-5 font-semibold text-urgent">14416</a>
            </div>
          </div>
          <div className="rounded-3xl border border-line bg-white p-6">
            <h2 className="flex items-center gap-2 font-semibold text-ink"><Mail className="h-5 w-5 text-brand" />{t('sp.other.t')}</h2>
            <p className="mt-3 text-[15px] text-ink-soft">{t('sp.faq')} <Link href={localePath(lang, '/faq')} className="font-semibold text-brand underline">{t('h.faq')}</Link></p>
            <p className="mt-3 text-[15px] text-ink-soft">{t('sp.grievance')} <Link href="/grievance" className="font-semibold text-brand underline">{t('lg.grievance')}</Link></p>
          </div>
        </aside>
      </section>
    </Shell>
  );
}

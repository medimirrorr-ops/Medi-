// Home page: what MediMirror does (consult, medicines, skin check), live numbers, verified doctors, trust and
// guidelines, joining as a professional, common questions. Live data is fetched on the server and refreshed
// every 5 minutes; if the API is not reachable the page still renders without it.
import Link from 'next/link';
import { ArrowRight, BadgeCheck, Bike, Check, Download, FileLock2, HeartHandshake, Languages, Pill, ScanLine, ShieldCheck, Store, Stethoscope, UserPlus, UserRound } from 'lucide-react';
import { LOCALES, localePath, type Lang } from '@/i18n/config';
import { getT, metaFor } from '@/i18n/server';
import { JsonLd } from './JsonLd';
import { HOME_FAQ_IDS as HOME_FAQ, landingLd } from './schema';
import { HeroSlider } from './HeroSlider';
import { Emph, LangRoot, MarketingFooter, MarketingHeader } from './Chrome';
import { DoctorTile, fetchJson, type PublicDoctor } from './Care';
import { ServiceTabs } from './ServiceTabs';

const N = LOCALES.length;
export const GUIDES = {
  tm: 'https://esanjeevani.mohfw.gov.in/assets/guidelines/Telemedicine_Practice_Guidelines.pdf',
  dpdp: 'https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf',
};
type Stats = { doctors: number; shops: number; partners: number; patients: number; consultations: number; deliveries: number };


export function homeMeta(lang: Lang) {
  const t = getT(lang);
  return metaFor(lang, '', `MediMirror: ${t('h.tagline')}`, t('hm.sub', { n: N }), true);
}

export async function Landing({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const q = lang === 'en' ? '' : `?lang=${lang}`;
  const [statsRes, docsRes] = await Promise.all([fetchJson<Stats>('/v1/stats'), fetchJson<PublicDoctor[]>('/v1/doctors?limit=6')]);
  const stats = statsRes && statsRes !== 'missing' ? statsRes : null;
  const docs = Array.isArray(docsRes) ? docsRes : [];
  const statLabels = t('hm.stats.labels').split('|');
  const statValues = stats ? [stats.doctors, stats.shops, stats.partners, stats.patients, stats.consultations, stats.deliveries] : [];
  const hasStats = statValues.some((v) => v > 0);
  const trustTitles = t('hm.trust.items').split('|');
  const trustDesc = t('hm.trust.desc').split('|');
  const trustIcons = [Stethoscope, FileLock2, ShieldCheck, BadgeCheck];
  const banT = t('hm.ban.t', { n: N }).split('|');
  const banD = t('hm.ban.d').split('|');
  const banIcons = [HeartHandshake, Languages, BadgeCheck, ShieldCheck];

  const services = [
    { key: 'consult', icon: Stethoscope, title: t('hm.svc.consult'), desc: t('hm.svc.consult.d'), steps: t('hm.svc.consult.steps').split('|'), href: localePath(lang, '/doctors') },
    { key: 'medicines', icon: Pill, title: t('hm.svc.medicines'), desc: t('hm.svc.medicines.d'), steps: t('hm.svc.medicines.steps').split('|'), href: localePath(lang, '/how-it-works') },
    { key: 'skin', icon: ScanLine, title: t('hm.svc.skin'), desc: t('hm.svc.skin.d'), steps: t('hm.svc.skin.steps').split('|'), href: `/app/scan${q}` },
  ];

  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path="" />
      <JsonLd data={landingLd(lang)} />

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line bg-[linear-gradient(180deg,#fff_0%,#F4F1EA_100%)]">
        <div className="absolute inset-0 -z-0 bg-[radial-gradient(ellipse_at_85%_10%,rgba(47,111,107,.16),transparent_55%),radial-gradient(ellipse_at_5%_95%,rgba(233,185,73,.18),transparent_50%)]" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-5 pb-10 pt-10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-12 md:pb-14 md:pt-16">
          <div className="min-w-0 animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-soft bg-white px-3.5 py-1.5 text-[13px] font-semibold text-brand-deep shadow-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/mark-64.webp" alt="" width={20} height={20} className="h-5 w-5 rounded-md" /> {t('hm.kicker')}
            </span>
            <h1 className="mt-6 font-display text-[38px] leading-[1.06] tracking-tight text-ink sm:text-[44px] md:text-[60px]">
              <Emph text={t('hm.h1')} className="text-brand not-italic underline decoration-sun decoration-[6px] underline-offset-[10px]" />
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft md:text-[19px]">{t('hm.sub', { n: N })}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/signup${q}`} className="inline-flex h-14 items-center gap-2.5 rounded-full bg-brand px-7 text-base font-semibold text-white shadow-lift transition hover:bg-brand-dark" data-testid="hero-register">
                <UserPlus className="h-5 w-5" /> {t('hm.cta.register')}
              </Link>
              <Link href={`/login${q}`} className="inline-flex h-14 items-center gap-2 rounded-full border border-line-strong bg-white px-7 text-base font-semibold text-ink transition hover:border-ink-faint">
                {t('hm.cta.login')}
              </Link>
            </div>
          </div>

          {/* What MediMirror does, as slides */}
          <div className="min-w-0 animate-fade-up [animation-delay:120ms]">
            <HeroSlider
              slides={[
                { key: 'consult', title: t('hm.svc.consult'), desc: t('hm.svc.consult.d') },
                { key: 'medicines', title: t('hm.svc.medicines'), desc: t('hm.svc.medicines.d') },
                { key: 'skin', title: t('hm.svc.skin'), desc: t('hm.svc.skin.d') },
                { key: 'helper', title: t('hm.svc.helper'), desc: t('hm.svc.helper.d') },
              ]}
              labels={{
                region: t('hm.svc.title'), prev: t('hm.slide.prev'), next: t('hm.slide.next'), go: t('hm.slide.go'), pause: t('hm.slide.pause'), play: t('hm.slide.play'),
                video: t('bk.mode.video'), token: t('ps.token', { n: 7 }), join: t('ap.video.join'), ai: t('sk.view.ai'),
                derm: t('hm.sl.derm'), verified: t('hm.sl.verified'), km: t('hm.sl.km'), steps: t('hm.sl.steps'),
                shop: t('hm.sl.shop'), stock: t('hm.sl.stock'), code: t('hm.sl.code'),
                result: t('out.see_a_doctor_soon'), private: t('hm.sl.private'), q: t('hm.sl.q'), a: t('hm.sl.a'),
                listen: t('c.listen'), helper: t('as.title'),
              }}
            />
          </div>
        </div>
        {/* Why people trust it: a sideways strip on phones, a row of four on wider screens */}
        <div className="relative mx-auto max-w-6xl px-5 pb-14 md:pb-20" data-testid="hero-banners">
          {/* tabIndex: the strip scrolls sideways on phones, so keyboard users must be able to focus it */}
          <ul tabIndex={0} className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
            {banT.map((title, n) => {
              const Icon = banIcons[n] ?? ShieldCheck;
              return (
                <li key={n} className="flex w-[78%] shrink-0 snap-start items-start gap-3 rounded-2xl border border-line bg-white/90 p-4 shadow-card backdrop-blur sm:w-[45%] md:w-auto">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand"><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-snug text-ink">{title}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-ink-soft">{banD[n]}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <main>
        {/* Services */}
        <section className="mx-auto max-w-6xl px-5 py-16 md:py-24" aria-labelledby="svc-title">
          <h2 id="svc-title" className="max-w-2xl font-display text-[34px] leading-tight tracking-tight md:text-[44px]">{t('hm.svc.title')}</h2>
          <ServiceTabs items={services.map(({ icon: _i, ...s }) => s)} startLabel={t('hm.svc.start')} />
        </section>

        {/* Live numbers */}
        <section className="border-y border-line bg-brand-deep text-white" aria-labelledby="stats-title">
          <div className="mx-auto max-w-6xl px-5 py-12">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="stats-title" className="font-display text-2xl md:text-3xl">{t('hm.stats.title')}</h2>
              {hasStats && <p className="text-[13px] text-white/70">{t('hm.stats.note')}</p>}
            </div>
            {hasStats ? (
              <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-6" data-testid="stats">
                {statValues.map((v, i) => (
                  <div key={statLabels[i]}>
                    <dd className="font-display text-4xl tabular-nums text-sun">{v.toLocaleString('en-IN')}</dd>
                    <dt className="mt-1 text-[14px] text-white/80">{statLabels[i]}</dt>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-4 max-w-2xl text-white/80" data-testid="stats-empty">{t('hm.stats.empty')}</p>
            )}
          </div>
        </section>

        {/* Doctors */}
        <section className="mx-auto max-w-6xl px-5 py-16 md:py-24" aria-labelledby="docs-title">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="docs-title" className="font-display text-[34px] leading-tight tracking-tight md:text-[44px]">{t('hm.docs.title')}</h2>
              <p className="mt-3 max-w-2xl text-lg text-ink-soft">{t('hm.docs.sub')}</p>
            </div>
            <Link href={localePath(lang, '/doctors')} className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
              {t('hm.docs.all')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
            </Link>
          </div>
          {docs.length ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{docs.map((d) => <DoctorTile key={d.id} d={d} lang={lang} />)}</div>
          ) : (
            <p className="mt-8 rounded-2xl border border-dashed border-line-strong bg-white p-6 text-ink-soft">
              {t('hm.docs.empty')} <Link href={localePath(lang, '/for/doctors')} className="font-semibold text-brand underline">{t('f.join.doctor')}</Link>
            </p>
          )}
        </section>

        {/* Skin check */}
        <section className="bg-white py-16 md:py-24" aria-labelledby="skin-title">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 md:grid-cols-2">
            <div>
              <h2 id="skin-title" className="font-display text-[34px] leading-tight tracking-tight md:text-[44px]">{t('hm.skin.title')}</h2>
              <p className="mt-4 text-lg leading-relaxed text-ink-soft">{t('hm.skin.sub')}</p>
              <Link href={localePath(lang, '/how-it-works') + '#skin'} className="mt-6 inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
                {t('hm.skin.more')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['out.see_a_doctor_soon', 'bg-urgent-bg text-urgent border-urgent-line'],
                ['out.monitor', 'bg-monitor-bg text-monitor border-monitor-line'],
                ['out.low_concern', 'bg-low-bg text-low border-low-line'],
                ['out.cant_tell', 'bg-unsure-bg text-unsure border-unsure-line'],
              ].map(([k, cls]) => (
                <div key={k} className={`rounded-2xl border p-4 font-display text-lg leading-snug ${cls}`}>{t(k as 'out.monitor')}</div>
              ))}
            </div>
          </div>
        </section>

        {/* Trust + guidelines */}
        <section className="mx-auto max-w-6xl px-5 py-16 md:py-24" aria-labelledby="trust-title">
          <h2 id="trust-title" className="font-display text-[34px] leading-tight tracking-tight md:text-[44px]">{t('hm.trust.title')}</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trustTitles.map((title, i) => {
              const Icon = trustIcons[i] ?? ShieldCheck;
              return (
                <div key={title} className="rounded-3xl border border-line bg-white p-6 shadow-card">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-tint text-brand"><Icon className="h-5 w-5" /></span>
                  <h3 className="mt-4 font-semibold leading-snug text-ink">{title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">{trustDesc[i]}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-8 rounded-3xl border border-line bg-paper-light p-6">
            <h3 className="font-semibold text-ink">{t('hm.guides.title')}</h3>
            <ul className="mt-3 grid gap-2 text-[15px] md:grid-cols-3">
              <li><a href={GUIDES.tm} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-2 py-1.5 font-medium text-brand hover:underline"><Download className="mt-0.5 h-4 w-4 shrink-0" />{t('hm.guides.tm')}</a></li>
              <li><a href={GUIDES.dpdp} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-2 py-1.5 font-medium text-brand hover:underline"><Download className="mt-0.5 h-4 w-4 shrink-0" />{t('hm.guides.dpdp')}</a></li>
              <li><Link href="/privacy" className="inline-flex items-start gap-2 py-1.5 font-medium text-brand hover:underline"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />{t('hm.guides.privacy')}</Link></li>
            </ul>
          </div>
        </section>

        {/* Join */}
        <section className="bg-ink py-16 text-white md:py-24" aria-labelledby="join-title">
          <div className="mx-auto max-w-6xl px-5">
            <h2 id="join-title" className="font-display text-[34px] leading-tight md:text-[44px]">{t('hm.roles.title')}</h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {([
                ['patients', 'patient', UserRound],
                ['doctors', 'doctor', Stethoscope],
                ['shops', 'shop', Store],
                ['partners', 'partner', Bike],
              ] as const).map(([page, role, Icon]) => (
                <Link key={page} href={localePath(lang, `/for/${page}`)} className="group flex flex-col rounded-3xl bg-white/[.07] p-6 ring-1 ring-white/10 transition hover:bg-white/[.12]" data-testid={`role-${role}`}>
                  <Icon className="h-7 w-7 text-sun" />
                  <h3 className="mt-4 text-xl font-semibold">{t(`role.${role}`)}</h3>
                  <p className="mt-1.5 flex-1 text-[15px] leading-snug text-white/70">{t(`role.${role}.sub`)}</p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-sun">
                    {t('for.join')} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5 rtl:-scale-x-100" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-5 py-16 md:py-24" aria-labelledby="faq-title">
          <h2 id="faq-title" className="font-display text-[34px] tracking-tight md:text-[44px]">{t('hm.faq.title')}</h2>
          <div className="mt-8 divide-y divide-line border-y border-line">
            {HOME_FAQ.map((id) => (
              <details key={id} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {t(`fq.${id}q` as 'fq.general.1q')}
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong text-ink-soft transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-ink-soft">{t(`fq.${id}a` as 'fq.general.1a', { n: N })}</p>
              </details>
            ))}
          </div>
          <Link href={localePath(lang, '/faq')} className="mt-6 inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
            {t('hm.faq.all')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
          </Link>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="relative overflow-hidden rounded-[36px] bg-brand-deep px-8 py-14 text-center text-white md:py-20">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(233,185,73,.35),transparent_60%)]" aria-hidden />
            <div className="relative">
              <h2 className="mx-auto max-w-2xl font-display text-[34px] tracking-tight md:text-[48px]">{t('hm.cta.title')}</h2>
              <p className="mx-auto mt-3 max-w-xl text-lg text-white/80">{t('hm.cta.sub')}</p>
              <Link href={`/signup${q}`} className="mt-8 inline-flex h-14 items-center gap-2.5 rounded-full bg-white px-8 font-semibold text-ink transition hover:bg-paper">
                <UserPlus className="h-5 w-5" /> {t('hm.cta.register')}
              </Link>
              <ul className="mx-auto mt-8 flex max-w-2xl flex-wrap justify-center gap-x-6 gap-y-2 text-[14px] text-white/80">
                {t('au.side.points').split('|').map((p) => <li key={p} className="flex items-center gap-1.5"><Check className="h-4 w-4 text-sun" />{p}</li>)}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

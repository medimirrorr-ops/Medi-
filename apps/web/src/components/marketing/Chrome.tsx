// Server components shared by the marketing pages: header with language switcher, footer, page wrapper.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import { LOCALES, localeInfo, localePath, type Lang } from '@/i18n/config';
import { getT } from '@/i18n/server';
import { Narrator } from '../Narrator';
import { Sahayak, SosButton } from '../Sahayak';
import { sahayakLabels } from '@/lib/sahayak';
import { AccountButtons, MobileMenu, SiteTabBar, TextSize } from './HeaderClient';
import { InstallCard, PwaClient } from '../ServiceWorker';
import { SiteFooter } from '../SiteFooter';
import { BrandMark, Wordmark } from '../BrandMark';
import { JsonLd } from './JsonLd';
import { siteLd } from './schema';

export function MLogo({ light }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5" dir="ltr">
      <BrandMark className="h-9 w-9" light={light} />
      <Wordmark light={light} />
    </span>
  );
}

export const appHref = (lang: Lang, path = '/app') => (lang === 'en' ? path : `${path}?lang=${lang}`);

/** No-JS language menu: links to the same page in every language. */
export function LangMenu({ lang, path, dark }: { lang: Lang; path: string; dark?: boolean }) {
  const t = getT(lang);
  return (
    <details className="group relative" data-noread>
      <summary
        className={`flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition [&::-webkit-details-marker]:hidden ${dark ? 'text-white hover:bg-white/15' : 'border border-line bg-white text-ink hover:border-line-strong'}`}
        aria-label={t('lang.change')}
        data-testid="lang-menu"
      >
        <Languages className={`h-4 w-4 ${dark ? 'text-white/80' : 'text-ink-soft'}`} />
        <span>{localeInfo(lang).name}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition group-open:rotate-180 ${dark ? 'text-white/70' : 'text-ink-faint'}`} />
      </summary>
      <div className="absolute end-0 z-50 mt-2 w-[min(92vw,440px)] rounded-2xl border border-line bg-white p-2 text-ink shadow-lift">
        <LangGrid lang={lang} path={path} />
      </div>
    </details>
  );
}

/** Pages that exist in English only (the legal text): another language opens its home page instead. */
const ENGLISH_ONLY = ['/privacy', '/terms', '/grievance'];

/** Every language as a link to the same page: native name, with the English name below. */
export function LangGrid({ lang, path }: { lang: Lang; path: string }) {
  const own = !ENGLISH_ONLY.includes(path);
  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
      {LOCALES.map((l) => (
        <Link
          key={l.code}
          href={own || l.code === 'en' ? localePath(l.code, path) : localePath(l.code)}
          hrefLang={l.code}
          lang={l.code}
          aria-current={l.code === lang ? 'page' : undefined}
          className={`rounded-xl px-3 py-2 text-[15px] font-semibold leading-tight transition ${l.code === lang ? 'bg-brand-tint text-brand-deep' : 'text-ink hover:bg-paper'}`}
        >
          {l.name}
          {l.code !== 'en' && <span className="mt-0.5 block text-[11px] font-medium text-ink-faint" lang="en">{l.english}</span>}
        </Link>
      ))}
    </div>
  );
}

/** Main navigation of the website, in order. `match` decides which item is highlighted. */
export function siteNav(lang: Lang) {
  const t = getT(lang);
  return [
    { href: localePath(lang), label: t('h.home'), match: (p: string) => p === '' },
    { href: localePath(lang, '/how-it-works'), label: t('h.how'), match: (p: string) => p === '/how-it-works' },
    { href: localePath(lang, '/doctors'), label: t('h.doctors'), match: (p: string) => p.startsWith('/doctors') },
    { href: localePath(lang, '/conditions'), label: t('h.skin'), match: (p: string) => p.startsWith('/conditions') || p.startsWith('/learn') },
    { href: localePath(lang, '/faq'), label: t('h.faq'), match: (p: string) => p === '/faq' },
    { href: localePath(lang, '/support'), label: t('h.support'), match: (p: string) => p === '/support' },
  ];
}

export function MarketingHeader({ lang, path }: { lang: Lang; path: string; anchors?: boolean }) {
  const t = getT(lang);
  const nav = siteNav(lang);
  const sl = sahayakLabels(t);
  const narr = { listen: t('c.listen'), stop: t('c.stop') };
  const text = { title: t('h.text'), smaller: t('h.text.smaller'), normal: t('h.text.normal'), larger: t('h.text.larger') };
  const account = { login: t('h.login'), register: t('h.register'), dashboard: t('h.dashboard') };
  return (
    <>
      <a href="#main" className="skip-link rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white">{t('h.skip')}</a>
      {/* Utility bar (desktop): tagline, text size, listen, language, emergency */}
      <div className="hidden bg-brand-deep text-white lg:block print:hidden">
        <div className="mx-auto flex h-11 max-w-6xl items-center gap-3 px-5 text-[13px]">
          <p className="truncate text-white/80">{t('h.tagline')}</p>
          <div className="ms-auto flex items-center gap-1">
            <TextSize labels={text} dark />
            <span className="mx-1 h-5 w-px bg-white/20" aria-hidden />
            <Narrator labels={narr} dark compact />
            <span className="mx-1 h-5 w-px bg-white/20" aria-hidden />
            <LangMenu lang={lang} path={path} dark />
            <SosButton labels={sl} className="ms-1" />
          </div>
        </div>
      </div>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center gap-4 px-5">
          <Link href={localePath(lang)} aria-label="MediMirror" className="shrink-0">
            <MLogo />
          </Link>
          <nav className="ms-4 hidden items-center gap-1 lg:flex" aria-label={t('h.menu')}>
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={n.match(path) ? 'page' : undefined}
                className={`relative whitespace-nowrap rounded-full px-3 py-2 text-[15px] font-semibold transition ${n.match(path) ? 'text-brand-deep' : 'text-ink-soft hover:bg-black/[.04] hover:text-ink'}`}
              >
                {n.label}
                {n.match(path) && <span className="absolute inset-x-3 -bottom-[13px] h-[3px] rounded-full bg-brand" aria-hidden />}
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <AccountButtons labels={account} lang={lang} className="hidden lg:flex" />
            <Narrator labels={narr} compact className="lg:hidden" />
            <SosButton labels={sl} className="lg:hidden" />
            <MobileMenu links={[...nav.map(({ href, label }) => ({ href, label })), { href: localePath(lang, '/about'), label: t('h.about') }]} labels={{ open: t('h.menu'), close: t('h.menu.close') }} lang={lang} account={account}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Narrator labels={narr} />
                <TextSize labels={text} />
              </div>
              <LangGrid lang={lang} path={path} />
            </MobileMenu>
          </div>
        </div>
      </header>
      <div id="main" tabIndex={-1} className="outline-none" />
    </>
  );
}

export function MarketingFooter({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const q = lang === 'en' ? '' : `?lang=${lang}`;
  const L = (href: string, label: string) => ({ href, label });
  return (
    <SiteFooter
      about={t('f.about')}
      groups={[
        { title: t('f.services'), links: [L(localePath(lang, '/doctors'), t('f.consult')), L(localePath(lang, '/how-it-works'), t('f.medicines')), L(localePath(lang, '/how-it-works') + '#skin', t('f.skin')), L(localePath(lang, '/conditions'), t('h.skin')), L(localePath(lang, '/learn/abcde'), t('land.nav.abcde'))] },
        { title: t('f.pro'), links: [L(localePath(lang, '/for/doctors'), t('f.join.doctor')), L(localePath(lang, '/for/shops'), t('f.join.shop')), L(localePath(lang, '/for/partners'), t('f.join.partner')), L(`/signup${q}`, t('h.register'))] },
        { title: t('f.help'), links: [L(localePath(lang, '/about'), t('h.about')), L(localePath(lang, '/how-it-works'), t('h.how')), L(localePath(lang, '/faq'), t('h.faq')), L(localePath(lang, '/support'), t('h.support'))] },
        { title: t('f.legal'), links: [L('/privacy', t('lg.privacy')), L('/terms', t('lg.terms')), L('/grievance', t('lg.grievance'))] },
      ]}
      languages={{ title: t('f.langs'), links: LOCALES.map((l) => ({ href: localePath(l.code), label: l.name, lang: l.code })) }}
      emergencyTitle={t('sos.title')}
      call108={t('sos.108')}
      call112={t('sos.112')}
      rights={t('f.rights', { year: new Date().getFullYear() })}
      disclaimer={t('f.disclaimer')}
      install={<InstallCard labels={{ title: t('pw.title'), body: t('pw.body'), install: t('pw.install'), ios: t('pw.ios') }} />}
    />
  );
}

/** Sets the language and direction for a whole marketing page. */
export function LangRoot({ lang, children }: { lang: Lang; children: ReactNode }) {
  const info = localeInfo(lang);
  return (
    <div lang={info.code} dir={info.dir} className="min-h-dvh overflow-x-clip bg-paper pb-[calc(4rem+env(safe-area-inset-bottom))] text-ink lg:pb-0">
      <JsonLd data={siteLd(lang)} />
      {children}
      <Sahayak labels={sahayakLabels(getT(lang))} lang={lang} raised />
      <SiteTabBar labels={tabLabels(lang)} lang={lang} />
      <PwaClient labels={pwaLabels(lang)} raised />
    </div>
  );
}

/** "Notice skin changes *early*." → the starred word is emphasised. */
export function Emph({ text, className }: { text: string; className: string }) {
  const parts = text.split('*');
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <em key={i} className={className}>{p}</em> : <span key={i}>{p}</span>))}
    </>
  );
}

function tabLabels(lang: Lang) {
  const t = getT(lang);
  return { home: t('h.home'), doctors: t('h.doctors'), skin: t('f.skin'), help: t('f.help'), login: t('h.login'), dashboard: t('h.dashboard') };
}

function pwaLabels(lang: Lang) {
  const t = getT(lang);
  return { title: t('pw.title'), body: t('pw.body'), install: t('pw.install'), later: t('pw.later'), ios: t('pw.ios'), update: t('pw.update'), updateBtn: t('pw.update.btn'), offline: t('pw.offline') };
}

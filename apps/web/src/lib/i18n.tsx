'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { en, type BaseDict, type CareDict, type Dict, type Key, type MoreDict, type SiteDict } from '@/i18n/en';
import { DEFAULT_LANG, isLang, localeInfo, type Lang } from '@/i18n/config';
import { getSettings, saveSettings } from './db';

export type { Lang };
export type TKey = Key;
type Vars = Record<string, string | number>;
type T = (key: Key, vars?: Vars) => string;

// Each language is its own chunk, loaded only when chosen.
const loaders: Record<Exclude<Lang, 'en'>, () => Promise<{ default: BaseDict }>> = {
  hi: () => import('@/i18n/locales/hi'),
  raj: () => import('@/i18n/locales/raj'),
  pa: () => import('@/i18n/locales/pa'),
  gu: () => import('@/i18n/locales/gu'),
  mr: () => import('@/i18n/locales/mr'),
  bn: () => import('@/i18n/locales/bn'),
  ta: () => import('@/i18n/locales/ta'),
  te: () => import('@/i18n/locales/te'),
  kn: () => import('@/i18n/locales/kn'),
  ml: () => import('@/i18n/locales/ml'),
  or: () => import('@/i18n/locales/or'),
  as: () => import('@/i18n/locales/as'),
  ur: () => import('@/i18n/locales/ur'),
  bho: () => import('@/i18n/locales/bho'),
};

// Care-network strings, also one chunk per language.
const careLoaders: Record<Exclude<Lang, 'en'>, () => Promise<{ default: CareDict }>> = {
  hi: () => import('@/i18n/care/locales/hi'),
  raj: () => import('@/i18n/care/locales/raj'),
  pa: () => import('@/i18n/care/locales/pa'),
  gu: () => import('@/i18n/care/locales/gu'),
  mr: () => import('@/i18n/care/locales/mr'),
  bn: () => import('@/i18n/care/locales/bn'),
  ta: () => import('@/i18n/care/locales/ta'),
  te: () => import('@/i18n/care/locales/te'),
  kn: () => import('@/i18n/care/locales/kn'),
  ml: () => import('@/i18n/care/locales/ml'),
  or: () => import('@/i18n/care/locales/or'),
  as: () => import('@/i18n/care/locales/as'),
  ur: () => import('@/i18n/care/locales/ur'),
  bho: () => import('@/i18n/care/locales/bho'),
};

// Helper, consent, security and admin strings, also one chunk per language.
const moreLoaders: Record<Exclude<Lang, 'en'>, () => Promise<{ default: MoreDict }>> = {
  hi: () => import('@/i18n/more/locales/hi'),
  raj: () => import('@/i18n/more/locales/raj'),
  pa: () => import('@/i18n/more/locales/pa'),
  gu: () => import('@/i18n/more/locales/gu'),
  mr: () => import('@/i18n/more/locales/mr'),
  bn: () => import('@/i18n/more/locales/bn'),
  ta: () => import('@/i18n/more/locales/ta'),
  te: () => import('@/i18n/more/locales/te'),
  kn: () => import('@/i18n/more/locales/kn'),
  ml: () => import('@/i18n/more/locales/ml'),
  or: () => import('@/i18n/more/locales/or'),
  as: () => import('@/i18n/more/locales/as'),
  ur: () => import('@/i18n/more/locales/ur'),
  bho: () => import('@/i18n/more/locales/bho'),
};

// Website, sign-in, portal and app-install strings, also one chunk per language.
const siteLoaders: Record<Exclude<Lang, 'en'>, () => Promise<{ default: SiteDict }>> = {
  hi: () => import('@/i18n/site/locales/hi'),
  raj: () => import('@/i18n/site/locales/raj'),
  pa: () => import('@/i18n/site/locales/pa'),
  gu: () => import('@/i18n/site/locales/gu'),
  mr: () => import('@/i18n/site/locales/mr'),
  bn: () => import('@/i18n/site/locales/bn'),
  ta: () => import('@/i18n/site/locales/ta'),
  te: () => import('@/i18n/site/locales/te'),
  kn: () => import('@/i18n/site/locales/kn'),
  ml: () => import('@/i18n/site/locales/ml'),
  or: () => import('@/i18n/site/locales/or'),
  as: () => import('@/i18n/site/locales/as'),
  ur: () => import('@/i18n/site/locales/ur'),
  bho: () => import('@/i18n/site/locales/bho'),
};

async function loadDict(lang: Lang): Promise<Dict> {
  if (lang === 'en') return en;
  const [base, care, more, site] = await Promise.all([loaders[lang](), careLoaders[lang](), moreLoaders[lang](), siteLoaders[lang]()]);
  return { ...base.default, ...care.default, ...more.default, ...site.default };
}

export function interpolate(s: string, vars?: Vars) {
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: T; ready: boolean }>({
  lang: DEFAULT_LANG,
  setLang: () => {},
  t: (k, v) => interpolate(en[k], v),
  ready: false,
});

const LANG_KEY = 'mm-app-lang';
function readLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return isLang(v) ? v : null;
  } catch {
    return null;
  }
}
function writeLang(l: Lang) {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {}
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ lang: Lang; dict: Dict }>({ lang: DEFAULT_LANG, dict: en });
  const [ready, setReady] = useState(false);

  const apply = useCallback(async (l: Lang) => {
    const dict = await loadDict(l).catch(() => en);
    setState({ lang: l, dict });
  }, []);

  useEffect(() => {
    (async () => {
      // The language is the phone's choice, not the account's: it is read before anyone has signed in (each
      // account's database opens only after sign-in), so it lives in localStorage. Older installs kept it in the
      // database; that value is still used once.
      const stored = readLang() ?? (await getSettings()).lang;
      // A localised landing page links to /app?lang=xx: adopt that language.
      const fromUrl = new URLSearchParams(window.location.search).get('lang');
      const l = isLang(fromUrl) ? fromUrl : stored;
      if (isLang(l)) writeLang(l);
      await apply(isLang(l) ? l : DEFAULT_LANG);
      setReady(true);
    })();
  }, [apply]);

  useEffect(() => {
    const info = localeInfo(state.lang);
    document.documentElement.lang = info.code;
    document.documentElement.dir = info.dir;
  }, [state.lang]);

  const setLang = useCallback(
    (l: Lang) => {
      writeLang(l);
      saveSettings({ lang: l }).catch(() => {});
      apply(l);
    },
    [apply],
  );
  const t = useCallback<T>((k, v) => interpolate(state.dict[k] ?? en[k] ?? k, v), [state.dict]);
  return <Ctx.Provider value={{ lang: state.lang, setLang, t, ready }}>{children}</Ctx.Provider>;
}

export const useT = () => useContext(Ctx);

export function formatDate(ts: number, lang: Lang, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  try {
    return new Intl.DateTimeFormat(localeInfo(lang).intl, opts).format(ts);
  } catch {
    return new Intl.DateTimeFormat('en-IN', opts).format(ts);
  }
}

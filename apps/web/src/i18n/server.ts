// Server-side dictionaries for the statically generated marketing pages (landing, guides, condition pages).
import { en, type Dict, type Key } from './en';
import { LANGS, localePath, type Lang } from './config';
import hi from './locales/hi';
import raj from './locales/raj';
import pa from './locales/pa';
import gu from './locales/gu';
import mr from './locales/mr';
import bn from './locales/bn';
import ta from './locales/ta';
import te from './locales/te';
import kn from './locales/kn';
import ml from './locales/ml';
import or from './locales/or';
import as from './locales/as';
import ur from './locales/ur';
import bho from './locales/bho';

import c_hi from './care/locales/hi';
import c_raj from './care/locales/raj';
import c_pa from './care/locales/pa';
import c_gu from './care/locales/gu';
import c_mr from './care/locales/mr';
import c_bn from './care/locales/bn';
import c_ta from './care/locales/ta';
import c_te from './care/locales/te';
import c_kn from './care/locales/kn';
import c_ml from './care/locales/ml';
import c_or from './care/locales/or';
import c_as from './care/locales/as';
import c_ur from './care/locales/ur';
import c_bho from './care/locales/bho';

import m_hi from './more/locales/hi';
import m_raj from './more/locales/raj';
import m_pa from './more/locales/pa';
import m_gu from './more/locales/gu';
import m_mr from './more/locales/mr';
import m_bn from './more/locales/bn';
import m_ta from './more/locales/ta';
import m_te from './more/locales/te';
import m_kn from './more/locales/kn';
import m_ml from './more/locales/ml';
import m_or from './more/locales/or';
import m_as from './more/locales/as';
import m_ur from './more/locales/ur';
import m_bho from './more/locales/bho';

import s_hi from './site/locales/hi';
import s_raj from './site/locales/raj';
import s_pa from './site/locales/pa';
import s_gu from './site/locales/gu';
import s_mr from './site/locales/mr';
import s_bn from './site/locales/bn';
import s_ta from './site/locales/ta';
import s_te from './site/locales/te';
import s_kn from './site/locales/kn';
import s_ml from './site/locales/ml';
import s_or from './site/locales/or';
import s_as from './site/locales/as';
import s_ur from './site/locales/ur';
import s_bho from './site/locales/bho';

const DICTS: Record<Lang, Dict> = {
  en,
  hi: { ...hi, ...c_hi, ...m_hi, ...s_hi },
  raj: { ...raj, ...c_raj, ...m_raj, ...s_raj },
  pa: { ...pa, ...c_pa, ...m_pa, ...s_pa },
  gu: { ...gu, ...c_gu, ...m_gu, ...s_gu },
  mr: { ...mr, ...c_mr, ...m_mr, ...s_mr },
  bn: { ...bn, ...c_bn, ...m_bn, ...s_bn },
  ta: { ...ta, ...c_ta, ...m_ta, ...s_ta },
  te: { ...te, ...c_te, ...m_te, ...s_te },
  kn: { ...kn, ...c_kn, ...m_kn, ...s_kn },
  ml: { ...ml, ...c_ml, ...m_ml, ...s_ml },
  or: { ...or, ...c_or, ...m_or, ...s_or },
  as: { ...as, ...c_as, ...m_as, ...s_as },
  ur: { ...ur, ...c_ur, ...m_ur, ...s_ur },
  bho: { ...bho, ...c_bho, ...m_bho, ...s_bho },
};

export function getT(lang: Lang) {
  const d = DICTS[lang] ?? en;
  return (k: Key, vars?: Record<string, string | number>) => {
    let s = d[k] ?? en[k] ?? k;
    if (vars) for (const [n, v] of Object.entries(vars)) s = s.split(`{${n}}`).join(String(v));
    return s;
  };
}

export const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

/** hreflang alternates for a marketing path, for Next metadata. */
export function alternates(lang: Lang, path = '') {
  const languages: Record<string, string> = Object.fromEntries(LANGS.map((l) => [l, `${BASE_URL}${localePath(l, path)}`]));
  languages['x-default'] = `${BASE_URL}${localePath('en', path)}`;
  return { canonical: `${BASE_URL}${localePath(lang, path)}`, languages };
}

/** The link-preview picture (WhatsApp, Facebook, X, search results): the MediMirror logo card. */
export const OG_IMAGES = [{ url: `${BASE_URL}/brand/og-image.webp`, width: 1200, height: 630, alt: 'MediMirror: Your Health, Our Priority', type: 'image/webp' }];

/** Title/description + hreflang for a marketing page. */
export function pageMeta(lang: Lang, path: string, title: Key, desc: Key, absoluteTitle = false) {
  const t = getT(lang);
  return {
    title: absoluteTitle ? { absolute: t(title) } : t(title),
    description: t(desc),
    alternates: alternates(lang, path),
    openGraph: { title: t(title), description: t(desc), locale: lang, type: 'website' as const, siteName: 'MediMirror', images: OG_IMAGES },
    twitter: { card: 'summary_large_image' as const, images: [OG_IMAGES[0].url] },
  };
}

export const NON_EN = LANGS.filter((l) => l !== 'en');

/** Metadata from already-translated strings (for titles that need {placeholders}). */
export function metaFor(lang: Lang, path: string, title: string, description: string, absoluteTitle = false) {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: alternates(lang, path),
    openGraph: { title, description, locale: lang, type: 'website' as const, siteName: 'MediMirror', images: OG_IMAGES },
    twitter: { card: 'summary_large_image' as const, images: [OG_IMAGES[0].url] },
  };
}

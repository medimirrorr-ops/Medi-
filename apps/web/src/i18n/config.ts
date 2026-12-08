// Supported languages. Adding one = add a row here + a file in ./locales (typed Dict, checked by scripts/check-locales.mjs).
export const LOCALES = [
  { code: 'en', name: 'English', english: 'English', intl: 'en-IN', dir: 'ltr' },
  { code: 'hi', name: 'हिन्दी', english: 'Hindi', intl: 'hi-IN', dir: 'ltr' },
  { code: 'raj', name: 'राजस्थानी', english: 'Rajasthani', intl: 'hi-IN', dir: 'ltr' },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', english: 'Punjabi', intl: 'pa-IN', dir: 'ltr' },
  { code: 'gu', name: 'ગુજરાતી', english: 'Gujarati', intl: 'gu-IN', dir: 'ltr' },
  { code: 'mr', name: 'मराठी', english: 'Marathi', intl: 'mr-IN', dir: 'ltr' },
  { code: 'bn', name: 'বাংলা', english: 'Bengali', intl: 'bn-IN', dir: 'ltr' },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil', intl: 'ta-IN', dir: 'ltr' },
  { code: 'te', name: 'తెలుగు', english: 'Telugu', intl: 'te-IN', dir: 'ltr' },
  { code: 'kn', name: 'ಕನ್ನಡ', english: 'Kannada', intl: 'kn-IN', dir: 'ltr' },
  { code: 'ml', name: 'മലയാളം', english: 'Malayalam', intl: 'ml-IN', dir: 'ltr' },
  { code: 'or', name: 'ଓଡ଼ିଆ', english: 'Odia', intl: 'or-IN', dir: 'ltr' },
  { code: 'as', name: 'অসমীয়া', english: 'Assamese', intl: 'as-IN', dir: 'ltr' },
  { code: 'ur', name: 'اردو', english: 'Urdu', intl: 'ur-IN', dir: 'rtl' },
  { code: 'bho', name: 'भोजपुरी', english: 'Bhojpuri', intl: 'hi-IN', dir: 'ltr' },
] as const;

export type Lang = (typeof LOCALES)[number]['code'];
export const LANGS = LOCALES.map((l) => l.code) as Lang[];
export const DEFAULT_LANG: Lang = 'en';
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && (LANGS as string[]).includes(x);
export const localeInfo = (l: Lang) => LOCALES.find((x) => x.code === l) ?? LOCALES[0];

/** BCP-47 tag for hreflang / html lang. */
export const hreflang = (l: Lang) => l;

/**
 * Translations other than English have not been reviewed by a native speaker yet (Phase 4 exit gate).
 * Flip a language to true only after a named reviewer signs it off in docs/TRANSLATIONS.md.
 */
export const REVIEWED: Record<Lang, boolean> = Object.fromEntries(LANGS.map((l) => [l, l === 'en'])) as Record<Lang, boolean>;

/** Path of a marketing page in a language: English lives at the root, others under /<code>. */
export const localePath = (l: Lang, path = '') => (l === 'en' ? path || '/' : `/${l}${path}`);

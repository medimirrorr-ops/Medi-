import {
  Fraunces,
  Noto_Nastaliq_Urdu,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Gujarati,
  Noto_Sans_Gurmukhi,
  Noto_Sans_Kannada,
  Noto_Sans_Malayalam,
  Noto_Sans_Oriya,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
  Plus_Jakarta_Sans,
} from 'next/font/google';

// Self-hosted by next/font (no request to Google at runtime, so the strict CSP holds).
// Script fonts are not preloaded: each @font-face has a unicode-range, so a browser only
// downloads the script it actually has to draw.
const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Fraunces({ subsets: ['latin'], variable: '--font-display', display: 'swap', axes: ['opsz', 'SOFT'] });
const deva = Noto_Sans_Devanagari({ subsets: ['devanagari'], variable: '--font-deva', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const beng = Noto_Sans_Bengali({ subsets: ['bengali'], variable: '--font-beng', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const guru = Noto_Sans_Gurmukhi({ subsets: ['gurmukhi'], variable: '--font-guru', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const gujr = Noto_Sans_Gujarati({ subsets: ['gujarati'], variable: '--font-gujr', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const taml = Noto_Sans_Tamil({ subsets: ['tamil'], variable: '--font-taml', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const telu = Noto_Sans_Telugu({ subsets: ['telugu'], variable: '--font-telu', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const knda = Noto_Sans_Kannada({ subsets: ['kannada'], variable: '--font-knda', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const mlym = Noto_Sans_Malayalam({ subsets: ['malayalam'], variable: '--font-mlym', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const orya = Noto_Sans_Oriya({ subsets: ['oriya'], variable: '--font-orya', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });
const arab = Noto_Nastaliq_Urdu({ subsets: ['arabic'], variable: '--font-arab', display: 'swap', weight: ['400', '500', '600', '700'], preload: false });

export const fontVars = [sans, display, deva, beng, guru, gujr, taml, telu, knda, mlym, orya, arab].map((f) => f.variable).join(' ');

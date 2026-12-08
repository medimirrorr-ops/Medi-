import type { Metadata, Viewport } from 'next';
import { fontVars } from './fonts';
import { LOCALES } from '@/i18n/config';

// Marketing pages live under /<lang>; set <html lang/dir> before first paint so screen readers and fonts are right.
const RTL = LOCALES.filter((l) => l.dir === 'rtl').map((l) => l.code);
// Also applies the saved text size (A- / A / A+) before first paint, so the page does not jump.
const LANG_SCRIPT = `(function(){var h=document.documentElement;try{var z=localStorage.getItem('mm-text');if(z==='sm'||z==='lg'||z==='xl')h.dataset.text=z;}catch(e){}var c=location.pathname.split('/')[1];var L=${JSON.stringify(LOCALES.map((l) => l.code))};if(L.indexOf(c)>0){h.lang=c;h.dir=${JSON.stringify(RTL)}.indexOf(c)>=0?'rtl':'ltr';}})();`;
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'MediMirror: doctors, medicines and skin care near you', template: '%s · MediMirror' },
  description:
    'Consult verified doctors in person or on video, get medicines from nearby shops with home delivery, and check skin spots with your phone. In 15 Indian languages. Not a diagnosis.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  applicationName: 'MediMirror',
  openGraph: { siteName: 'MediMirror', type: 'website', images: [{ url: '/brand/og-image.webp', width: 1200, height: 630, alt: 'MediMirror' }] },
  twitter: { card: 'summary_large_image', images: ['/brand/og-image.webp'] },
  appleWebApp: { capable: true, title: 'MediMirror', statusBarStyle: 'default' },
  manifest: '/manifest.webmanifest',
  icons: { icon: [{ url: '/favicon-256.png', sizes: '256x256', type: 'image/png' }, { url: '/brand/mark-64.webp', sizes: '64x64', type: 'image/webp' }, { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { themeColor: '#2F6F6B', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_SCRIPT }} />
      </head>
      <body className="font-sans">{children}</body>
    </html>
  );
}

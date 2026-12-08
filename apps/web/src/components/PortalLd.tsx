'use client';

// schema.org structured data for the signed-in pages (patient, doctor, medical shop and delivery partner portals,
// the skin check, log-in and sign-up). These pages are not indexed (robots: noindex), but they still describe
// themselves the same way as the public pages: the organisation, the website, the kind of page, who it is for,
// and where it sits (breadcrumbs). Nothing personal is ever put here: no names, numbers or health details, only
// the page's own label from the menu.
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { localeInfo, type Lang } from '@/i18n/config';
import { JsonLd } from './marketing/JsonLd';
import { useT, type TKey } from '@/lib/i18n';

export type Section = 'patient' | 'doctor' | 'shop' | 'partner' | 'admin' | 'app' | 'auth';

const AUDIENCE: Record<Section, object> = {
  patient: { '@type': 'PeopleAudience', audienceType: 'Patient' },
  app: { '@type': 'PeopleAudience', audienceType: 'Patient' },
  doctor: { '@type': 'MedicalAudience', audienceType: 'Clinician' },
  shop: { '@type': 'BusinessAudience', audienceType: 'Pharmacy' },
  partner: { '@type': 'Audience', audienceType: 'Medicine delivery partner' },
  admin: { '@type': 'Audience', audienceType: 'MediMirror staff' },
  auth: { '@type': 'Audience', audienceType: 'Patients, doctors, medical shops and delivery partners' },
};

/** The schema.org page type for a signed-in route. */
export function pageType(path: string, section: Section): string {
  if (path === '/profile') return 'ProfilePage';
  if (path === '/help') return 'ContactPage';
  if (path === '/patient') return 'SearchResultsPage'; // "Find a doctor"
  if (section === 'app' || path === '/app' || path.startsWith('/app/')) return 'MedicalWebPage'; // the skin check
  if (/^\/(patient\/(appointments|prescriptions|orders|records)|doctor(\/patients)?|shop(\/orders)?|partner|partner\/earnings|notifications|admin(\/.*)?)$/.test(path)) return 'CollectionPage';
  return 'WebPage';
}

export function PortalLd({ section, name, lang, trail = [] }: { section: Section; name: string; lang: Lang; trail?: { name: string; path: string }[] }) {
  const path = usePathname();
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  if (!origin) return null;
  const org = `${origin}/#org`;
  const crumbs = [{ name: 'MediMirror', path: '/' }, ...trail, ...(trail.some((x) => x.path === path) ? [] : [{ name, path }])];
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': ['Organization', 'MedicalOrganization'], '@id': org, name: 'MediMirror', url: `${origin}/`, logo: `${origin}/brand/mark-512.webp` },
          { '@type': 'WebSite', '@id': `${origin}/#site`, url: `${origin}/`, name: 'MediMirror', publisher: { '@id': org } },
          {
            '@type': pageType(path, section),
            '@id': `${origin}${path}#page`,
            url: `${origin}${path}`,
            name,
            inLanguage: localeInfo(lang).code,
            isPartOf: { '@id': `${origin}/#site` },
            publisher: { '@id': org },
            audience: AUDIENCE[section],
            isAccessibleForFree: true,
            breadcrumb: { '@id': `${origin}${path}#crumbs` },
          },
          {
            '@type': 'BreadcrumbList',
            '@id': `${origin}${path}#crumbs`,
            itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: `${origin}${c.path}` })),
          },
        ],
      }}
    />
  );
}

/** Log-in, sign-up and password pages (inside I18nProvider). */
export function AuthLd() {
  const path = usePathname();
  const { t, lang } = useT();
  const key = path.startsWith('/signup') ? 'h.register' : path.startsWith('/forgot') || path.startsWith('/reset') ? 'au.forgot' : 'h.login';
  return <PortalLd section="auth" lang={lang} name={t(key as TKey)} />;
}

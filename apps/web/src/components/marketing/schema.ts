// schema.org structured data for the public pages (rich results in Google, clearer meaning for every search engine).
import type { Key } from '@/i18n/en';
import { LOCALES, localePath, localeInfo, type Lang } from '@/i18n/config';

export const HOME_FAQ_IDS = ['general.1', 'consult.1', 'medicines.2', 'skin.1', 'privacy.1'] as const;
import { BASE_URL, getT } from '@/i18n/server';

const url = (lang: Lang, path = '') => `${BASE_URL}${localePath(lang, path)}`;
const ORG_ID = `${BASE_URL}/#org`;

export const organization = () => ({
  '@type': ['Organization', 'MedicalOrganization'],
  '@id': ORG_ID,
  name: 'MediMirror',
  alternateName: 'MediMirror Health',
  slogan: 'Your Health, Our Priority',
  description:
    'Doctors in person or on video, medicines from nearby licensed shops with home delivery, and a phone skin check, in 15 Indian languages. Not a diagnosis.',
  url: `${BASE_URL}/`,
  logo: { '@type': 'ImageObject', url: `${BASE_URL}/brand/mark-512.webp`, width: 512, height: 512, caption: 'MediMirror' },
  image: { '@type': 'ImageObject', url: `${BASE_URL}/brand/og-image.webp`, width: 1200, height: 630 },
  areaServed: { '@type': 'Country', name: 'India' },
  knowsLanguage: LOCALES.map((l) => l.code),
  isAccessibleForFree: true,
  contactPoint: [
    { '@type': 'ContactPoint', contactType: 'customer support', url: `${BASE_URL}/support`, areaServed: 'IN', availableLanguage: LOCALES.map((l) => l.english) },
    { '@type': 'ContactPoint', contactType: 'grievance officer', url: `${BASE_URL}/grievance`, areaServed: 'IN' },
  ],
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'MediMirror services',
    itemListElement: [
      { '@type': 'Offer', itemOffered: { '@type': 'MedicalProcedure', name: 'Doctor visit in person or on video' } },
      { '@type': 'Offer', itemOffered: { '@type': 'Service', name: 'Medicines from nearby licensed medical shops, with home delivery' } },
      { '@type': 'Offer', price: '0', priceCurrency: 'INR', itemOffered: { '@type': 'Service', name: 'Skin spot check with the phone camera (guidance, not a diagnosis)' } },
    ],
  },
});

/** On every public page: who runs the site, and the site itself (with a doctor search). */
export function siteLd(lang: Lang) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(),
      {
        '@type': 'WebSite',
        '@id': `${BASE_URL}/#site`,
        url: `${BASE_URL}/`,
        name: 'MediMirror',
        inLanguage: LOCALES.map((l) => l.code),
        publisher: { '@id': ORG_ID },
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${url(lang, '/doctors')}?q={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };
}

export function breadcrumbs(lang: Lang, trail: { name: string; path: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: 'MediMirror', path: '' }, ...trail].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, item: url(lang, x.path) })),
  };
}

export function landingLd(lang: Lang) {
  const t = getT(lang);
  const n = LOCALES.length;
  const faqs = HOME_FAQ_IDS.map((id) => ({
    '@type': 'Question',
    name: t(`fq.${id}q` as Key),
    acceptedAnswer: { '@type': 'Answer', text: t(`fq.${id}a` as Key, { n }) },
  }));
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url(lang)}#page`,
        url: url(lang),
        name: t('hm.h1').replace(/[*_]/g, ''),
        inLanguage: localeInfo(lang).code,
        isPartOf: { '@id': `${BASE_URL}/#site` },
        publisher: { '@id': ORG_ID },
        primaryImageOfPage: `${BASE_URL}/brand/og-image.webp`,
      },
      {
        '@type': 'WebApplication',
        publisher: { '@id': ORG_ID },
        name: 'MediMirror',
        url: BASE_URL,
        applicationCategory: 'HealthApplication',
        operatingSystem: 'Android, iOS, Windows, macOS (web browser)',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
        inLanguage: localeInfo(lang).code,
        description: t('hm.sub', { n: LOCALES.length }),
      },
      { '@type': 'FAQPage', mainEntity: faqs, inLanguage: localeInfo(lang).code },
    ],
  };
}

export function conditionLd(lang: Lang, id: string) {
  const t = getT(lang);
  const name = t(`cls.${id}` as Key);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'MedicalWebPage',
        url: url(lang, `/conditions/${id}`),
        name,
        inLanguage: localeInfo(lang).code,
        audience: { '@type': 'PeopleAudience', audienceType: 'Patient' },
        lastReviewed: '2026-12-07',
        publisher: { '@id': ORG_ID },
        about: {
          '@type': 'MedicalCondition',
          name,
          description: t(`cond.${id}.what` as Key),
          signOrSymptom: { '@type': 'MedicalSignOrSymptom', name: t(`cond.${id}.looks` as Key) },
        },
        disclaimer: t('c.not_diagnosis'),
      },
      breadcrumbs(lang, [{ name: t('cond.title'), path: '/conditions' }, { name, path: `/conditions/${id}` }]),
    ],
  };
}

export function simplePageLd(lang: Lang, path: string, title: Key, desc: Key, type: 'MedicalWebPage' | 'CollectionPage' = 'MedicalWebPage') {
  const t = getT(lang);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': type, url: url(lang, path), name: t(title), description: t(desc), inLanguage: localeInfo(lang).code, publisher: { '@id': ORG_ID } },
      breadcrumbs(lang, [{ name: t(title), path }]),
    ],
  };
}

const SERVICE: Record<string, string> = {
  patients: 'Doctor booking, prescriptions and medicine delivery',
  doctors: 'Telemedicine and appointment management for registered doctors',
  shops: 'Prescription requests for licensed medical shops',
  partners: 'Local medicine delivery work',
};

export function roleLd(lang: Lang, role: string) {
  const t = getT(lang);
  const path = `/for/${role}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        name: t(`for.${role}.h1` as Key),
        serviceType: SERVICE[role] ?? 'Health service',
        description: t(`for.${role}.desc` as Key),
        url: url(lang, path),
        provider: { '@id': ORG_ID },
        areaServed: { '@type': 'Country', name: 'India' },
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
        inLanguage: localeInfo(lang).code,
      },
      breadcrumbs(lang, [{ name: t(`for.${role}.h1` as Key), path }]),
    ],
  };
}

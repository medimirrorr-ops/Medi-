import type { MetadataRoute } from 'next';
import { LANGS, localePath } from '@/i18n/config';
import { CONDITIONS } from '@/components/marketing/conditions';
import { fetchJson, ROLE_PAGES } from '@/components/marketing/Care';
import { SITE_PAGES } from '@/components/marketing/SitePages';

export const revalidate = 3600; // doctor profiles are added as doctors are verified

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
const PATHS: { path: string; priority: number; freq: 'daily' | 'weekly' | 'monthly' }[] = [
  { path: '', priority: 1, freq: 'daily' },
  ...Object.values(SITE_PAGES).map((p) => ({ path: p.path, priority: 0.8, freq: 'monthly' as const })),
  { path: '/doctors', priority: 0.9, freq: 'daily' },
  ...ROLE_PAGES.map((r) => ({ path: `/for/${r}`, priority: 0.7, freq: 'monthly' as const })),
  { path: '/conditions', priority: 0.7, freq: 'monthly' },
  { path: '/learn/abcde', priority: 0.7, freq: 'monthly' },
  ...CONDITIONS.map((c) => ({ path: `/conditions/${c.id}`, priority: 0.6, freq: 'monthly' as const })),
];

const entry = (p: string, priority: number, changeFrequency: 'daily' | 'weekly' | 'monthly') =>
  LANGS.map((l) => ({
    url: `${BASE}${localePath(l, p)}`,
    changeFrequency,
    priority,
    alternates: { languages: { ...Object.fromEntries(LANGS.map((x) => [x, `${BASE}${localePath(x, p)}`])), 'x-default': `${BASE}${localePath('en', p)}` } },
  }));

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const docs = await fetchJson<{ id: string }[]>('/v1/doctors?limit=200');
  const doctorPaths = Array.isArray(docs) ? docs.map((d) => `/doctors/${d.id}`) : [];
  return [
    ...PATHS.flatMap((p) => entry(p.path, p.priority, p.freq)),
    ...doctorPaths.flatMap((p) => entry(p, 0.6, 'weekly')),
    ...['/privacy', '/terms', '/grievance'].map((p) => ({ url: `${BASE}${p}`, changeFrequency: 'yearly' as const, priority: 0.3 })),
  ];
}

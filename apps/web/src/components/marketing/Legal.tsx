// Layout for the legal pages (privacy notice, terms, grievance officer). English is the binding text; the in-app
// summaries are translated.
import type { ReactNode } from 'react';
import { BASE_URL } from '@/i18n/server';
import { LangRoot, MarketingFooter, MarketingHeader } from './Chrome';
import { JsonLd } from './JsonLd';

export const LEGAL_UPDATED = '7 December 2026';

export function LegalPage({ path, title, intro, children }: { path: string; title: string; intro: string; children: ReactNode }) {
  return (
    <LangRoot lang="en">
      <MarketingHeader lang="en" path={path} anchors={false} />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: title,
          description: intro,
          url: `${BASE_URL}${path}`,
          dateModified: '2026-12-07',
          publisher: { '@type': 'Organization', name: 'MediMirror', url: BASE_URL },
          breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'MediMirror', item: BASE_URL },
              { '@type': 'ListItem', position: 2, name: title, item: `${BASE_URL}${path}` },
            ],
          },
        }}
      />
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-10 md:pt-14">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand">MediMirror</p>
        <h1 className="mt-2 font-display text-4xl text-ink md:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-ink-faint">Last updated: {LEGAL_UPDATED}</p>
        <p className="mt-6 text-lg leading-relaxed text-ink-soft">{intro}</p>
        <div className="legal mt-8 space-y-8 text-[16px] leading-relaxed text-ink [&_h2]:font-display [&_h2]:text-2xl [&_h2]:text-ink [&_li]:ms-5 [&_li]:list-disc [&_li]:ps-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:space-y-1.5 [&_a]:font-semibold [&_a]:text-brand [&_a]:underline">
          {children}
        </div>
      </main>
      <MarketingFooter lang="en" />
    </LangRoot>
  );
}

/** Grievance officer details from the API (single source of truth: GRIEVANCE_OFFICER_* in services/api/.env). */
export async function legalInfo(): Promise<{ name: string; email: string; retention: number }> {
  try {
    const r = await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:8000'}/v1/legal`, { next: { revalidate: 300 } });
    const d = await r.json();
    return { name: d.grievance_officer?.name ?? '', email: d.grievance_officer?.email ?? '', retention: d.scan_retention_days ?? 180 };
  } catch {
    return { name: '', email: '', retention: 180 };
  }
}

// The footer, for the website (server-rendered) and the app (portals, skin check). No hooks: it renders on the
// server and in client components alike.
// - Phone: each link group is a closed section; tapping its heading opens the links under it (native
//   <details>, so it works without JavaScript and is read correctly by screen readers).
// - Tablet and desktop: the groups are open columns.
import Link from 'next/link';
import { ChevronDown, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandMark, Wordmark } from './BrandMark';

export type FooterLink = { href: string; label: string; lang?: string };
export type FooterGroup = { title: string; links: FooterLink[] };
export type FooterProps = {
  about: string;
  groups: FooterGroup[];
  languages?: { title: string; links: FooterLink[] };
  call108: string;
  call112: string;
  emergencyTitle: string;
  rights: string;
  disclaimer: string;
  install?: ReactNode; // the "install the app" card (client component), if wanted
  compact?: boolean; // inside the app: no brand column text, smaller padding
};

const linkCls = 'block rounded-lg py-2 text-[15px] text-white/75 transition hover:text-white md:py-1 md:text-[14px]';

function Links({ links }: { links: FooterLink[] }) {
  return (
    <ul className="space-y-0.5">
      {links.map((l) => (
        <li key={l.href + l.label}>
          <Link href={l.href} hrefLang={l.lang} lang={l.lang} className={linkCls}>{l.label}</Link>
        </li>
      ))}
    </ul>
  );
}

function Section({ g, testid }: { g: FooterGroup; testid?: string }) {
  return (
    <>
      {/* phone: closed until tapped */}
      <details className="group border-b border-white/10 md:hidden" data-testid={testid}>
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between text-[15px] font-semibold text-white [&::-webkit-details-marker]:hidden">
          {g.title}
          <ChevronDown className="h-5 w-5 text-white/60 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="pb-3">
          <Links links={g.links} />
        </div>
      </details>
      {/* tablet and desktop: open column */}
      <div className="hidden md:block">
        <p className="text-[12.5px] font-bold uppercase tracking-[.12em] text-white">{g.title}</p>
        <div className="mt-3">
          <Links links={g.links} />
        </div>
      </div>
    </>
  );
}

export function SiteFooter(p: FooterProps) {
  return (
    <footer className="bg-[#0B3D36] text-white print:hidden" data-testid="site-footer">
      <div className={`mx-auto max-w-6xl px-5 ${p.compact ? 'pt-8' : 'pt-12 md:pt-16'}`}>
        {p.install}
        <div className={`grid gap-8 md:gap-10 ${p.groups.length >= 4 ? 'md:grid-cols-[1.4fr_repeat(4,1fr)]' : 'md:grid-cols-[1.4fr_repeat(3,1fr)]'}`}>
          <div className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="MediMirror" dir="ltr">
              <BrandMark className="h-10 w-10 rounded-xl ring-1 ring-white/15" />
              <Wordmark light className="text-[22px]" />
            </Link>
            {!p.compact && <p className="max-w-sm text-[14px] leading-relaxed text-white/70">{p.about}</p>}
            <div className="rounded-2xl bg-white/[.06] p-3 ring-1 ring-white/10">
              <p className="px-1 text-[12.5px] font-bold uppercase tracking-[.12em] text-white/60">{p.emergencyTitle}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <a href="tel:108" className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#C0392B] text-[14px] font-semibold text-white hover:bg-[#A93226]" data-testid="footer-108">
                  <Phone className="h-4 w-4" /> 108
                </a>
                <a href="tel:112" className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/10 text-[14px] font-semibold text-white hover:bg-white/15" data-testid="footer-112">
                  <Phone className="h-4 w-4" /> 112
                </a>
              </div>
              <p className="sr-only">{p.call108}. {p.call112}.</p>
            </div>
          </div>
          <div className="md:contents">
            {p.groups.map((g, i) => <Section key={g.title} g={g} testid={i === 0 ? 'footer-section' : undefined} />)}
          </div>
        </div>

        {p.languages && (
          <div className="mt-6 md:mt-12">
            <details className="group border-b border-white/10 md:hidden">
              <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between text-[15px] font-semibold text-white [&::-webkit-details-marker]:hidden">
                {p.languages.title}
                <ChevronDown className="h-5 w-5 text-white/60 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="flex flex-wrap gap-2 pb-4">
                {p.languages.links.map((l) => (
                  <Link key={l.href} href={l.href} hrefLang={l.lang} lang={l.lang} className="rounded-full bg-white/10 px-3 py-1.5 text-[14px] text-white/85 hover:bg-white/20">{l.label}</Link>
                ))}
              </div>
            </details>
            <div className="hidden flex-wrap gap-x-4 gap-y-2 border-t border-white/10 pt-6 text-[13.5px] md:flex">
              {p.languages.links.map((l) => (
                <Link key={l.href} href={l.href} hrefLang={l.lang} lang={l.lang} className="text-white/65 hover:text-white">{l.label}</Link>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-8 border-t border-white/10 md:mt-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-[12.5px] leading-relaxed text-white/55 md:flex-row md:justify-between">
          <p>{p.rights}</p>
          <p className="md:max-w-[60%] md:text-end">{p.disclaimer}</p>
        </div>
      </div>
    </footer>
  );
}

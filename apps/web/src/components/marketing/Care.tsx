import { JsonLd } from './JsonLd';
import { roleLd, simplePageLd } from './schema';
// Public, indexable pages for the care network: who it is for (one page per role) and the doctor directory.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Bike, Building2, CheckCircle2, Clock, Languages, MapPin, Store, Stethoscope, UserRound } from 'lucide-react';
import type { Key } from '@/i18n/en';
import { BASE_URL, getT } from '@/i18n/server';
import { localePath, type Lang } from '@/i18n/config';
import { LangRoot, MarketingFooter, MarketingHeader } from './Chrome';

export const ROLE_PAGES = ['patients', 'doctors', 'shops', 'partners'] as const;
export type RolePage = (typeof ROLE_PAGES)[number];
export const isRolePage = (x: string): x is RolePage => (ROLE_PAGES as readonly string[]).includes(x);
const SIGNUP_ROLE: Record<RolePage, string> = { patients: 'patient', doctors: 'doctor', shops: 'shop', partners: 'partner' };
const ICON = { patients: UserRound, doctors: Stethoscope, shops: Store, partners: Bike };

const signupHref = (lang: Lang, role: string) => `/signup?role=${role}${lang === 'en' ? '' : `&lang=${lang}`}`;

export function RoleLanding({ lang, role }: { lang: Lang; role: RolePage }) {
  const t = getT(lang);
  const k = (s: string) => `for.${role}.${s}` as Key;
  const Icon = ICON[role];
  const others = ROLE_PAGES.filter((r) => r !== role);
  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path={`/for/${role}`} anchors={false} />
      <JsonLd data={roleLd(lang, role)} />
      <main>
        <section className="mx-auto max-w-6xl px-5 pb-10 pt-12 md:pt-20">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-tint px-3 py-1 text-sm font-semibold text-brand-deep">
            <Icon className="h-4 w-4" /> {t(`role.${SIGNUP_ROLE[role]}` as Key)}
          </span>
          <h1 className="mt-5 max-w-3xl font-display text-4xl leading-[1.1] tracking-tight md:text-6xl">{t(k('h1'))}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft md:text-xl">{t(k('sub'))}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={signupHref(lang, SIGNUP_ROLE[role])} className="inline-flex h-14 items-center gap-2 rounded-full bg-brand px-7 text-base font-semibold text-white shadow-sm transition hover:bg-brand-dark" data-testid="role-cta">
              {t(k('cta'))} <ArrowRight className="h-5 w-5 rtl:-scale-x-100" />
            </Link>
            <Link href={`/login${lang === 'en' ? '' : `?lang=${lang}`}`} className="inline-flex h-14 items-center rounded-full border border-line-strong bg-white px-7 text-base font-semibold transition hover:border-ink-faint">
              {t('c.login')}
            </Link>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-5 py-8 md:grid-cols-2">
          {t(k('points')).split('|').map((p) => (
            <div key={p} className="flex items-start gap-3 rounded-3xl border border-line bg-white p-5 shadow-card">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-low" />
              <p className="text-[17px] leading-relaxed">{p}</p>
            </div>
          ))}
        </section>

        <section className="mx-auto max-w-6xl px-5 py-12">
          <h2 className="font-display text-3xl md:text-4xl">{t('for.how')}</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-4">
            {t(k('steps')).split('|').map((s, i) => (
              <li key={s} className="rounded-3xl bg-ink p-6 text-white">
                <span className="font-display text-4xl text-sun">{i + 1}</span>
                <p className="mt-3 text-[17px] leading-snug">{s}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-3xl text-sm text-ink-soft">{t('c.not_diagnosis')}</p>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-16">
          <h2 className="text-lg font-semibold">{t('for.join')}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {others.map((r) => {
              const I = ICON[r];
              return (
                <Link key={r} href={localePath(lang, `/for/${r}`)} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 font-semibold transition hover:shadow-card">
                  <I className="h-5 w-5 text-brand" /> {t(`role.${SIGNUP_ROLE[r]}` as Key)}
                  <ArrowRight className="ms-auto h-4 w-4 text-ink-faint rtl:-scale-x-100" />
                </Link>
              );
            })}
          </div>
        </section>
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

// ── doctor directory ──────────────────────────────────────────────────────
export interface PublicDoctor {
  id: string; name: string; specialty: string; qualification: string; facility: string; facility_type: string; city: string;
  fee: number; languages: string; bio: string; pincode: string | null; lat: number | null; lng: number | null;
  availability: { days: number[]; start: string; end: string } | null;
}
const API = process.env.API_URL ?? 'http://127.0.0.1:8000';

export async function fetchJson<T>(path: string): Promise<T | null | 'missing'> {
  try {
    const r = await fetch(`${API}${path}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) });
    if (r.status === 404) return 'missing';
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null; // API not reachable (for example during a static build): render without data, revalidate later
  }
}

const doctorPath = (lang: Lang, id?: string) => localePath(lang, id ? `/doctors/${id}` : '/doctors');
const DAY_ISO = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function physicianLd(d: PublicDoctor, lang: Lang) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Physician',
    name: d.name,
    url: `${BASE_URL}${doctorPath(lang, d.id)}`,
    medicalSpecialty: d.specialty === 'dermatology' ? 'Dermatologic' : undefined,
    description: d.bio || undefined,
    knowsLanguage: d.languages || undefined,
    address: { '@type': 'PostalAddress', addressLocality: d.city || undefined, postalCode: d.pincode || undefined, addressCountry: 'IN' },
    geo: d.lat != null && d.lng != null ? { '@type': 'GeoCoordinates', latitude: d.lat, longitude: d.lng } : undefined,
    openingHours: d.availability?.days.length ? `${d.availability.days.map((x) => DAY_ISO[x]).join(',')} ${d.availability.start}-${d.availability.end}` : undefined,
    workLocation: { '@type': 'MedicalOrganization', name: d.facility },
  };
}

export function DoctorTile({ d, lang }: { d: PublicDoctor; lang: Lang }) {
  const t = getT(lang);
  return (
    <Link href={doctorPath(lang, d.id)} className="flex flex-col gap-2 rounded-3xl border border-line bg-white p-5 shadow-card transition hover:shadow-lift">
      <div className="flex items-center gap-2">
        <Stethoscope className="h-5 w-5 text-brand" />
        <h2 className="text-lg font-semibold">{d.name}</h2>
      </div>
      <p className="text-sm text-ink-soft">{t(`spec.${d.specialty}` as Key)}{d.qualification && ` · ${d.qualification}`}</p>
      <p className="flex items-center gap-1.5 text-sm text-ink-soft"><Building2 className="h-4 w-4" />{d.facility}{d.city && `, ${d.city}`}</p>
      <p className="mt-auto pt-2 text-sm font-semibold text-brand">{t('dir.book')} →</p>
    </Link>
  );
}

export async function DoctorDirectory({ lang }: { lang: Lang }) {
  const t = getT(lang);
  const list = await fetchJson<PublicDoctor[]>('/v1/doctors?limit=200');
  const docs = Array.isArray(list) ? list : null;
  // Always a CollectionPage with breadcrumbs; the doctors are listed in it when there are any.
  const ld = simplePageLd(lang, '/doctors', 'dir.title' as Key, 'dir.desc' as Key, 'CollectionPage');
  if (docs?.length)
    (ld['@graph'][0] as Record<string, unknown>).mainEntity = {
      '@type': 'ItemList',
      itemListElement: docs.map((d, i) => ({ '@type': 'ListItem', position: i + 1, url: `${BASE_URL}${doctorPath(lang, d.id)}` })),
    };
  return (
    <LangRoot lang={lang}>
      <JsonLd data={ld} />
      <MarketingHeader lang={lang} path="/doctors" anchors={false} />
      <main className="mx-auto max-w-6xl px-5 py-12 md:py-16">
        <h1 className="font-display text-4xl tracking-tight md:text-5xl">{t('dir.h1')}</h1>
        <p className="mt-3 max-w-2xl text-lg text-ink-soft">{t('dir.sub')}</p>
        <div className="mt-10">
          {docs === null ? (
            <p className="rounded-2xl bg-paper-light p-6 text-ink-soft">{t('dir.offline')}</p>
          ) : docs.length ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{docs.map((d) => <DoctorTile key={d.id} d={d} lang={lang} />)}</div>
            </>
          ) : (
            <p className="rounded-2xl bg-paper-light p-6 text-ink-soft">{t('dir.empty')} <Link href={localePath(lang, '/for/doctors')} className="font-semibold text-brand underline">{t('for.doctors.cta')}</Link></p>
          )}
        </div>
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

export async function getPublicDoctor(id: string) {
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(id)) return 'missing' as const;
  return fetchJson<PublicDoctor>(`/v1/doctors/${id}`);
}

export async function DoctorProfilePage({ lang, id }: { lang: Lang; id: string }) {
  const t = getT(lang);
  const d = await getPublicDoctor(id);
  if (d === 'missing') notFound();
  return (
    <LangRoot lang={lang}>
      <MarketingHeader lang={lang} path={`/doctors/${id}`} anchors={false} />
      <main className="mx-auto max-w-3xl px-5 py-12 md:py-16">
        <Link href={doctorPath(lang)} className="text-sm font-semibold text-brand">← {t('dir.h1')}</Link>
        {!d ? (
          <p className="mt-6 rounded-2xl bg-paper-light p-6 text-ink-soft">{t('dir.offline')}</p>
        ) : (
          <>
            <h1 className="mt-6 font-display text-4xl tracking-tight md:text-5xl">{d.name}</h1>
            <p className="mt-2 text-lg text-ink-soft">{t(`spec.${d.specialty}` as Key)}{d.qualification && ` · ${d.qualification}`}</p>
            <dl className="mt-8 grid gap-4 rounded-3xl border border-line bg-white p-6 shadow-card sm:grid-cols-2">
              <div><dt className="flex items-center gap-1.5 text-sm text-ink-soft"><Building2 className="h-4 w-4" />{t('ap.where')}</dt><dd className="mt-1 font-semibold">{d.facility}{d.city && `, ${d.city}`} · {t(`ftype.${d.facility_type}` as Key)}</dd></div>
              <div><dt className="text-sm text-ink-soft">{t('dir.fee')}</dt><dd className="mt-1 font-semibold">{d.fee ? `₹${d.fee}` : t('c.free')}</dd></div>
              {d.languages && <div><dt className="flex items-center gap-1.5 text-sm text-ink-soft"><Languages className="h-4 w-4" />{t('dir.langs')}</dt><dd className="mt-1 font-semibold">{d.languages}</dd></div>}
              {d.availability?.days.length ? (
                <div><dt className="flex items-center gap-1.5 text-sm text-ink-soft"><Clock className="h-4 w-4" />{t('dir.timings')}</dt><dd className="mt-1 font-semibold">{d.availability.days.map((x) => t(`day.${x}` as Key)).join(', ')} · <span dir="ltr">{d.availability.start}–{d.availability.end}</span></dd></div>
              ) : null}
              {d.pincode && <div><dt className="flex items-center gap-1.5 text-sm text-ink-soft"><MapPin className="h-4 w-4" />{t('auth.pincode')}</dt><dd className="mt-1 font-semibold">{d.pincode}</dd></div>}
            </dl>
            {d.bio && (<section className="mt-8"><h2 className="text-lg font-semibold">{t('dir.about')}</h2><p className="mt-2 leading-relaxed text-ink-soft">{d.bio}</p></section>)}
            <Link href={`/login?next=${encodeURIComponent(`/patient/doctors/${d.id}`)}${lang === 'en' ? '' : `&lang=${lang}`}`} className="mt-8 inline-flex h-14 items-center gap-2 rounded-full bg-brand px-7 font-semibold text-white transition hover:bg-brand-dark">
              {t('dir.book')} <ArrowRight className="h-5 w-5 rtl:-scale-x-100" />
            </Link>
            <p className="mt-6 text-sm text-ink-faint">{t('c.not_diagnosis')}</p>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(physicianLd(d, lang)).replace(/</g, '\\u003c') }} />
          </>
        )}
      </main>
      <MarketingFooter lang={lang} />
    </LangRoot>
  );
}

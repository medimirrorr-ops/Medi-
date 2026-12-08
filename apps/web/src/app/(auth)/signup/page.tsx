'use client';

// Registration wizard: who are you → email + mobile number → your details → work details (doctor, shop, delivery
// partner) → check and agree. No one-time codes: the person logs in with their email (or number) and password, or
// with Google. After "Continue with Google" the same steps follow, with name and email filled in and the password
// optional; the person still chooses their role and adds their own details.
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bike, CheckCircle2, Circle, Clock, Store, Stethoscope, UserPlus, UserRound } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { phoneOk, useAuth } from '@/lib/auth';
import { api, ApiError, ROLE_HOME, type GoogleReply, type Me, type Role } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { Choice, Field, FormError, Input, LocationField, Select, Textarea } from '@/components/care';
import { AuthFrame, GOOGLE_KEY, GoogleButton, PasswordInput, useProviders, type GoogleSignup } from '@/components/auth';

const ROLES: Role[] = ['patient', 'doctor', 'shop', 'partner'];
const ICONS: Record<string, typeof UserRound> = { patient: UserRound, doctor: Stethoscope, shop: Store, partner: Bike };
const SEXES = ['female', 'male', 'other'] as const;
const emailOk = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());
type Loc = { lat: number | null; lng: number | null; pincode: string; address?: string };

const abhaDigits = (s: string) => s.replace(/\D/g, '');
const fmtAbha = (s: string) => {
  const d = abhaDigits(s).slice(0, 14);
  return [d.slice(0, 2), d.slice(2, 6), d.slice(6, 10), d.slice(10, 14)].filter(Boolean).join('-');
};

export default function Signup() {
  const { t, lang } = useT();
  const { me, setMe } = useAuth();
  const router = useRouter();
  const providers = useProviders();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<Role>('patient');
  const [google, setGoogle] = useState<GoogleSignup | null>(null);
  const [f, setF] = useState({ name: '', phone: '', password: '', email: '', age: '', sex: '' as '' | (typeof SEXES)[number], abha: '' });
  const [agree, setAgree] = useState(false);
  const [loc, setLoc] = useState<Loc>({ lat: null, lng: null, pincode: '', address: '' });
  const [doc, setDoc] = useState({ registration_no: '', specialty: 'dermatology', qualification: '', facility: '', facility_type: 'clinic', city: '', fee: '0', languages: '', bio: '' });
  const [shop, setShop] = useState({ shop_name: '', license_no: '', hours: '' });
  const [partner, setPartner] = useState({ vehicle: 'bicycle', id_proof_last4: '', service_km: '8' });
  const [pending, setPending] = useState<Me | null>(null);
  const created = useRef(false);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = q.get('role');
    if (r && (ROLES as string[]).includes(r)) setRole(r as Role);
    if (q.get('google')) {
      try {
        const g = JSON.parse(sessionStorage.getItem(GOOGLE_KEY) || 'null') as GoogleSignup | null;
        if (g && Date.now() - g.at < 14 * 60_000) applyGoogle(g);
      } catch {}
    }
  }, []);
  useEffect(() => {
    if (me && !created.current) router.replace(ROLE_HOME[me.role]);
  }, [me, router]);

  function applyGoogle(g: GoogleSignup) {
    setGoogle(g);
    setF((s) => ({ ...s, name: s.name || g.name, email: s.email || g.email || '' }));
  }
  function onGoogle(r: GoogleReply) {
    if (r.status === 'logged_in') {
      setMe(r.me);
      return router.replace(ROLE_HOME[r.me.role]);
    }
    const g = { ticket: r.ticket, name: r.name, email: r.email, at: Date.now() };
    try {
      sessionStorage.setItem(GOOGLE_KEY, JSON.stringify(g));
    } catch {}
    applyGoogle(g);
  }

  const work = role !== 'patient';
  const names = t('au.reg.steps').split('|');
  const steps = [0, 1, 2, ...(work ? [3] : []), 4]; // step 3 (work details) only for doctors, shops and partners
  const pos = steps.indexOf(step);
  const set = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, k: keyof T) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setter((s) => ({ ...s, [k]: e.target.value }));

  /** Returns an error message for the current step, or null. */
  function problem(s: number): string | null {
    if (s === 1) {
      if (!emailOk(f.email)) return t('au.email.bad');
      if (!phoneOk(f.phone)) return t('auth.phone.bad');
    }
    if (s === 2) {
      if (f.name.trim().length < 2) return t('auth.name');
      if (!google && f.password.length < 8) return t('auth.password.short');
      if (google && f.password && f.password.length < 8) return t('auth.password.short');
      if (f.abha && abhaDigits(f.abha).length !== 14) return t('au.abha.bad');
      if (role === 'shop' && (loc.lat == null || loc.lng == null)) return t('auth.location.need_shop');
    }
    if (s === 3) {
      if (role === 'doctor' && (!doc.registration_no.trim() || !doc.facility.trim())) return t('auth.d.reg');
      if (role === 'shop' && (!shop.shop_name.trim() || !shop.license_no.trim())) return t('auth.s.license');
    }
    if (s === 4 && !agree) return t('lg.agree.need');
    return null;
  }
  function go(to: number) {
    setError(null);
    setStep(to);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function next(e: React.FormEvent) {
    e.preventDefault();
    const p = problem(step);
    if (p) return setError(p);
    if (step === 4) return submit();
    go(steps[pos + 1]);
  }

  async function submit() {
    const body: Record<string, unknown> = {
      role, name: f.name.trim(), phone: f.phone, lang, consent: agree,
      password: f.password || null, google_ticket: google?.ticket ?? null, email: f.email.trim() || null,
      age: f.age ? Number(f.age) : null, sex: f.sex || null, abha: f.abha ? abhaDigits(f.abha) : null,
      lat: loc.lat, lng: loc.lng, pincode: loc.pincode || null, address: loc.address || null,
    };
    if (role === 'doctor') body.doctor = { ...doc, fee: Number(doc.fee) || 0 };
    if (role === 'shop') body.shop = shop;
    if (role === 'partner') body.partner = { ...partner, service_km: Number(partner.service_km) || 8 };
    setBusy(true);
    setError(null);
    try {
      const m = await api<Me>('/auth/signup', { body });
      created.current = true;
      try {
        sessionStorage.removeItem(GOOGLE_KEY);
      } catch {}
      setMe(m);
      if (m.role === 'patient') router.replace(ROLE_HOME[m.role]);
      else setPending(m);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, '');
      if (err.status === 409 && /number|email/i.test(err.detail)) {
        go(1);
        setError(t('auth.exists'));
      } else if (err.status === 400 && google) {
        setGoogle(null); // the Google ticket expired: continue with a password instead
        go(2);
        setError(t('au.google.fail'));
      } else setError(err.status === 0 ? t('c.offline') : err.status >= 500 ? t('c.error') : err.detail || t('c.error'));
    } finally {
      setBusy(false);
    }
  }

  if (pending) {
    const labels = t('au.pending.steps').split('|');
    return (
      <AuthFrame tab="register" title={t('au.pending.title')} sub={t('au.pending.sub')}>
        <ol className="space-y-4" data-testid="pending">
          {labels.map((l, i) => (
            <li key={l} className="flex items-center gap-3 text-[16px]">
              {i === 0 ? <CheckCircle2 className="h-6 w-6 text-low" /> : i === 1 ? <Clock className="h-6 w-6 text-brand" /> : <Circle className="h-6 w-6 text-ink-faint" />}
              <span className={i === 0 ? 'font-semibold text-ink' : 'text-ink-soft'}>{l}</span>
            </li>
          ))}
        </ol>
        <Button className="mt-8" size="lg" full icon={ArrowRight} onClick={() => router.replace(ROLE_HOME[pending.role])} data-testid="pending-continue">
          {t('au.reg.next')}
        </Button>
      </AuthFrame>
    );
  }

  const review: [string, string][] = [
    [t('auth.role'), t(`role.${role}` as TKey)],
    [t('auth.name'), f.name],
    [t('auth.phone'), f.phone],
    ...(f.email ? [[t('au.email'), f.email] as [string, string]] : []),
    ...(f.age ? [[t('au.age'), f.age] as [string, string]] : []),
    ...(f.sex ? [[t('au.sex'), t('au.sex.opts').split('|')[SEXES.indexOf(f.sex)]] as [string, string]] : []),
    ...(f.abha ? [[t('au.abha'), fmtAbha(f.abha)] as [string, string]] : []),
    ...(loc.pincode ? [[t('auth.pincode'), loc.pincode] as [string, string]] : []),
    ...(role === 'doctor' ? [[t('auth.d.reg'), doc.registration_no] as [string, string], [t('auth.d.facility'), doc.facility] as [string, string]] : []),
    ...(role === 'shop' ? [[t('auth.s.name'), shop.shop_name] as [string, string], [t('auth.s.license'), shop.license_no] as [string, string]] : []),
  ];

  return (
    <div ref={top} className="scroll-mt-4">
      <AuthFrame tab="register" title={t('au.reg.title')} sub={step === 0 ? t('au.reg.sub') : undefined}>
        <div className="mb-6">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-brand" data-testid="step-label">
            {t('au.reg.step').replace('{n}', String(pos + 1)).replace('{total}', String(steps.length))} · {names[step]}
          </p>
          <div className="mt-2 flex gap-1.5" aria-hidden>
            {steps.map((s, i) => <span key={s} className={clsx('h-1.5 flex-1 rounded-full', i <= pos ? 'bg-brand' : 'bg-line')} />)}
          </div>
        </div>

        {google && <div className="mb-5"><Banner>{t('au.google.done').replace('{email}', google.email || google.name)}</Banner></div>}

        <form onSubmit={next} className="space-y-5" noValidate>
          {step === 0 && (
            <>
              <Choice name="role" value={role} onChange={setRole}
                options={ROLES.map((r) => ({ key: r, label: t(`role.${r}` as TKey), sub: t(`au.reg.role.${r}` as TKey), icon: ICONS[r] }))} />
              {role === 'partner' && <Banner>{t('auth.p.pitch')}</Banner>}
              {work && <p className="text-[13px] text-ink-soft">{t('auth.review')}</p>}
            </>
          )}

          {step === 1 && (
            <>
              <Field label={t('au.email')} hint={t('au.email.hint')}>
                <Input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={set(setF, 'email')} dir="ltr" required readOnly={!!google?.email} data-testid="email" />
              </Field>
              <Field label={t('auth.phone')} hint={t('auth.phone.hint')}>
                <Input type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={set(setF, 'phone')} dir="ltr" required data-testid="phone" />
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <Field label={t('auth.name')}>
                <Input autoComplete="name" value={f.name} onChange={set(setF, 'name')} required minLength={2} maxLength={80} data-testid="name" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('au.age')}>
                  <Input type="number" inputMode="numeric" min={0} max={120} value={f.age} onChange={set(setF, 'age')} dir="ltr" data-testid="age" />
                </Field>
                <Field label={t('au.sex')}>
                  <Select value={f.sex} onChange={set(setF, 'sex')} data-testid="sex">
                    <option value="">—</option>
                    {SEXES.map((s, i) => <option key={s} value={s}>{t('au.sex.opts').split('|')[i]}</option>)}
                  </Select>
                </Field>
              </div>
              <Field label={google ? t('au.password.optional') : t('auth.password')} hint={t('auth.password.hint')}>
                <PasswordInput value={f.password} onChange={(v) => setF((s) => ({ ...s, password: v }))} autoComplete="new-password" />
              </Field>
              {role === 'patient' && (
                <Field label={t('au.abha')} hint={t('au.abha.hint')}>
                  <Input inputMode="numeric" value={fmtAbha(f.abha)} onChange={(e) => setF((s) => ({ ...s, abha: abhaDigits(e.target.value).slice(0, 14) }))} placeholder="12-3456-7890-1234" dir="ltr" data-testid="abha" />
                </Field>
              )}
              <LocationField value={loc} onChange={setLoc} required={role === 'shop'} />
            </>
          )}

          {step === 3 && role === 'doctor' && (
            <div className="space-y-4">
              <Field label={t('auth.d.reg')}>
                <Input value={doc.registration_no} onChange={set(setDoc, 'registration_no')} required data-testid="reg" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('auth.d.specialty')}>
                  <Select value={doc.specialty} onChange={set(setDoc, 'specialty')}>
                    {['dermatology', 'general', 'other'].map((s) => <option key={s} value={s}>{t(`spec.${s}` as TKey)}</option>)}
                  </Select>
                </Field>
                <Field label={t('auth.d.qual')}>
                  <Input value={doc.qualification} onChange={set(setDoc, 'qualification')} />
                </Field>
                <Field label={t('auth.d.facility')}>
                  <Input value={doc.facility} onChange={set(setDoc, 'facility')} required data-testid="facility" />
                </Field>
                <Field label={t('auth.d.ftype')}>
                  <Select value={doc.facility_type} onChange={set(setDoc, 'facility_type')}>
                    {['govt_hospital', 'phc', 'chc', 'clinic'].map((s) => <option key={s} value={s}>{t(`ftype.${s}` as TKey)}</option>)}
                  </Select>
                </Field>
                <Field label={t('auth.d.city')}>
                  <Input value={doc.city} onChange={set(setDoc, 'city')} />
                </Field>
                <Field label={t('auth.d.fee')}>
                  <Input type="number" min={0} inputMode="numeric" value={doc.fee} onChange={set(setDoc, 'fee')} dir="ltr" />
                </Field>
              </div>
              <Field label={t('auth.d.langs')}>
                <Input value={doc.languages} onChange={set(setDoc, 'languages')} placeholder="Hindi, Rajasthani, English" />
              </Field>
              <Field label={t('auth.d.bio')}>
                <Textarea value={doc.bio} onChange={set(setDoc, 'bio')} maxLength={500} />
              </Field>
            </div>
          )}

          {step === 3 && role === 'shop' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('auth.s.name')}>
                <Input value={shop.shop_name} onChange={set(setShop, 'shop_name')} required data-testid="shop-name" />
              </Field>
              <Field label={t('auth.s.license')}>
                <Input value={shop.license_no} onChange={set(setShop, 'license_no')} required data-testid="license" />
              </Field>
              <Field label={t('auth.s.hours')} className="sm:col-span-2">
                <Input value={shop.hours} onChange={set(setShop, 'hours')} />
              </Field>
            </div>
          )}

          {step === 3 && role === 'partner' && (
            <div className="space-y-4">
              <Field label={t('auth.p.vehicle')}>
                <Select value={partner.vehicle} onChange={set(setPartner, 'vehicle')}>
                  {['walk', 'bicycle', 'motorbike'].map((s) => <option key={s} value={s}>{t(`veh.${s}` as TKey)}</option>)}
                </Select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('auth.p.id')}>
                  <Input inputMode="numeric" maxLength={4} value={partner.id_proof_last4} onChange={(e) => setPartner((s) => ({ ...s, id_proof_last4: e.target.value.replace(/\D/g, '') }))} dir="ltr" />
                </Field>
                <Field label={t('auth.p.km')}>
                  <Input type="number" min={1} max={30} inputMode="numeric" value={partner.service_km} onChange={set(setPartner, 'service_km')} dir="ltr" />
                </Field>
              </div>
            </div>
          )}

          {step === 4 && (
            <>
              <dl className="divide-y divide-line rounded-2xl border border-line" data-testid="review">
                {review.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-2.5 text-[15px]">
                    <dt className="text-ink-soft">{k}</dt>
                    <dd className="text-end font-semibold text-ink" dir="auto">{v}</dd>
                  </div>
                ))}
              </dl>
              <button type="button" onClick={() => go(2)} className="text-[14px] font-semibold text-brand">{t('au.review.edit')}</button>
              <div className="rounded-2xl border border-line-strong bg-paper-light p-4">
                <label className="flex items-start gap-3 text-[15px] leading-snug text-ink">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" data-testid="consent" />
                  <span>{t('lg.agree')}</span>
                </label>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 ps-8 text-[13px] font-semibold">
                  <Link href="/privacy" target="_blank" className="text-brand underline-offset-2 hover:underline">{t('lg.privacy')}</Link>
                  <Link href="/terms" target="_blank" className="text-brand underline-offset-2 hover:underline">{t('lg.terms')}</Link>
                </p>
                <p className="mt-2 ps-8 text-[13px] text-ink-faint">{t('auth.terms')}</p>
              </div>
            </>
          )}

          <FormError>{error}</FormError>
          <div className="flex gap-3">
            {pos > 0 && (
              <Button type="button" variant="secondary" size="lg" icon={ArrowLeft} onClick={() => go(steps[pos - 1])} data-testid="back">
                {t('au.reg.back')}
              </Button>
            )}
            <Button type="submit" size="lg" full icon={step === 4 ? UserPlus : ArrowRight} disabled={busy} data-testid={step === 4 ? 'signup-submit' : 'next'}>
              {step === 4 ? t('au.reg.create') : t('au.reg.next')}
            </Button>
          </div>
        </form>

        {step <= 1 && !google && providers?.google_client_id && <GoogleButton clientId={providers.google_client_id} onReply={onGoogle} onError={setError} />}
      </AuthFrame>
    </div>
  );
}

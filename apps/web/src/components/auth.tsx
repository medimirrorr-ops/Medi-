'use client';

// Shared parts of the login and registration pages: the two-column frame with Log in | Register tabs, a password
// field with show/hide, the one-time-code box (send, countdown, resend) and the "Continue with Google" button.
import clsx from 'clsx';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Eye, EyeOff, HeartPulse, KeyRound, ShieldCheck } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, ApiError, type GoogleReply, type OtpSent, type Providers } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { Field, Input } from '@/components/care';

/** Which sign-in methods the server offers. null while loading. */
export function useProviders() {
  const [p, setP] = useState<Providers | null>(null);
  useEffect(() => {
    api<Providers>('/auth/providers')
      .then(setP)
      .catch(() => setP({ password: true, otp: true, otp_channel: 'console', otp_dev: false, google_client_id: null }));
  }, []);
  return p;
}

/** Side panel (wide screens) + card with the Log in | Register tabs. */
export function AuthFrame({ tab, title, sub, children }: { tab: 'login' | 'register'; title: string; sub?: string; children: ReactNode }) {
  const { t, lang } = useT();
  const q = lang === 'en' ? '' : `?lang=${lang}`;
  const points = t('au.side.points').split('|');
  const tabCls = (on: boolean) =>
    clsx('flex-1 rounded-full py-2.5 text-center text-[15px] font-semibold transition', on ? 'bg-white text-brand-deep shadow-sm' : 'text-ink-soft hover:text-ink');
  return (
    <div className="grid overflow-hidden rounded-3xl border border-line bg-white shadow-card md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <aside className="hidden flex-col justify-between bg-brand-deep p-8 text-white md:flex">
        <div>
          <HeartPulse className="h-9 w-9 text-white/90" aria-hidden />
          <h2 className="mt-5 font-display text-2xl leading-tight">{t('au.side.title')}</h2>
          <ul className="mt-6 space-y-3.5">
            {points.map((p) => (
              <li key={p} className="flex gap-3 text-[15px] leading-snug text-white/90">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-white/70" aria-hidden /> {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="mt-8 flex gap-2 text-[13px] leading-snug text-white/70">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden /> {t('auth.review')}
        </p>
      </aside>
      <div className="p-6 md:p-8">
        <nav className="flex gap-1 rounded-full bg-paper-light p-1" aria-label={t('au.tab.login') + ' / ' + t('au.tab.register')}>
          <Link href={`/login${q}`} className={tabCls(tab === 'login')} aria-current={tab === 'login' ? 'page' : undefined} data-testid="tab-login">
            {t('au.tab.login')}
          </Link>
          <Link href={`/signup${q}`} className={tabCls(tab === 'register')} aria-current={tab === 'register' ? 'page' : undefined} data-testid="tab-register">
            {t('au.tab.register')}
          </Link>
        </nav>
        <h1 className="mt-6 font-display text-3xl text-ink">{title}</h1>
        {sub && <p className="mt-1.5 text-ink-soft">{sub}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

export function PasswordInput({ value, onChange, autoComplete, testid = 'password' }: { value: string; onChange: (v: string) => void; autoComplete: string; testid?: string }) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} className="pe-12" dir="ltr" data-testid={testid} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t('au.hide') : t('au.show')} aria-pressed={show}
        className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-ink-faint hover:text-ink">
        {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
}

/**
 * "Forgot password?" only (log-in and registration use no codes): sends a 6-digit code for the account with this email
 * or mobile number (POST /v1/auth/otp) and keeps the 60-second resend timer. A local test server returns the code
 * (dev_code), which is shown so the app works without a mail server.
 */
export function OtpBox({ phone, purpose, email, code, onCode, valid, onError }: {
  phone: string; purpose: 'reset'; email?: string; code: string; onCode: (c: string) => void;
  valid: boolean; onError: (msg: string | null) => void;
}) {
  const { t } = useT();
  const [sent, setSent] = useState<OtpSent | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const sentTo = useRef('');

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  useEffect(() => {
    // a different number needs a new code
    if (sent && sentTo.current !== phone) {
      setSent(null);
      onCode('');
    }
  }, [phone, sent, onCode]);

  const send = useCallback(async () => {
    onError(null);
    setBusy(true);
    try {
      const r = await api<OtpSent>('/auth/otp', { body: { phone, purpose, email: email || undefined } });
      sentTo.current = phone;
      setSent(r);
      setWait(60);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, '');
      if (err.status === 409) onError(t('auth.exists'));
      else if (err.status === 429) {
        onError(err.detail);
        setWait(60);
      } else onError(err.status === 0 ? t('c.offline') : err.status === 422 ? t('auth.phone.bad') : err.detail || t('c.error'));
    } finally {
      setBusy(false);
    }
  }, [phone, purpose, email, onError, t]);

  if (!sent)
    return (
      <Button type="button" variant="secondary" full icon={KeyRound} onClick={send} disabled={busy || !valid || wait > 0} data-testid="otp-send">
        {wait > 0 ? t('au.otp.wait').replace('{s}', String(wait)) : t('au.otp.send')}
      </Button>
    );
  const masked = phone.includes('@') ? phone.replace(/^(.{2})[^@]*/, '$1***') : phone.replace(/\D/g, '').slice(-10).replace(/^(\d{2})\d{4}/, '$1****');
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-paper-light p-4">
      <p className="text-[14px] text-ink-soft" role="status">{t('au.otp.sent').replace('{phone}', masked)}</p>
      {sent.dev_code && <Banner>{t('au.otp.dev').replace('{code}', sent.dev_code)}</Banner>}
      <Field label={t('au.otp.code')}>
        <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => onCode(e.target.value.replace(/\D/g, ''))}
          className="text-center text-xl tracking-[0.5em]" dir="ltr" data-testid="otp-code" />
      </Field>
      <button type="button" onClick={send} disabled={busy || wait > 0} className="text-[14px] font-semibold text-brand disabled:text-ink-faint" data-testid="otp-resend">
        {wait > 0 ? t('au.otp.wait').replace('{s}', String(wait)) : t('au.otp.resend')}
      </button>
    </div>
  );
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; itp_support?: boolean }) => void;
          renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
        };
      };
    };
  }
}

let gsiLoading: Promise<void> | null = null;
function loadGsi() {
  if (window.google?.accounts) return Promise.resolve();
  gsiLoading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gsiLoading = null;
      reject(new Error('gsi'));
    };
    document.head.appendChild(s);
  });
  return gsiLoading;
}

export const GOOGLE_KEY = 'mm-google-signup';
export type GoogleSignup = { ticket: string; name: string; email: string | null; at: number };

/**
 * Google Identity Services button. Shown only when the server has GOOGLE_CLIENT_ID. Google's script is loaded only
 * here, after the page asks for it. The ID token goes to our server, which checks it with Google.
 */
export function GoogleButton({ clientId, onReply, onError }: { clientId: string; onReply: (r: GoogleReply) => void; onError: (msg: string) => void }) {
  const { t, lang } = useT();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef({ onReply, onError });
  cb.current = { onReply, onError };

  useEffect(() => {
    let off = false;
    loadGsi()
      .then(() => {
        if (off || !box.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          itp_support: true,
          callback: async ({ credential }) => {
            try {
              cb.current.onReply(await api<GoogleReply>('/auth/google', { body: { credential } }));
            } catch (e) {
              cb.current.onError(t(e instanceof ApiError && e.status === 409 ? 'au.google.linked' : 'au.google.fail'));
            }
          },
        });
        window.google.accounts.id.renderButton(box.current, {
          theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: lang, width: Math.min(box.current.offsetWidth || 320, 400),
        });
      })
      .catch(() => !off && setFailed(true));
    return () => {
      off = true;
    };
  }, [clientId, lang, t]);

  return (
    <div>
      <div className="my-5 flex items-center gap-3 text-[13px] font-semibold uppercase tracking-wide text-ink-faint">
        <span className="h-px flex-1 bg-line" /> {t('au.or')} <span className="h-px flex-1 bg-line" />
      </div>
      {failed ? <p className="text-center text-[14px] text-ink-soft">{t('au.google.fail')}</p> : <div ref={box} className="flex min-h-11 justify-center" aria-label={t('au.google')} data-testid="google-btn" />}
    </div>
  );
}

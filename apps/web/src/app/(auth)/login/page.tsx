'use client';

// Log in: email (or mobile number) + password, or Continue with Google when the server has a Google client ID.
// No one-time codes for logging in. "Forgot password?" sends a code to the account's email to set a new password.
// A Google account that is new to MediMirror goes on to registration.
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { KeyRound, LogIn } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { safeNext, useAuth } from '@/lib/auth';
import { api, ROLE_HOME, type GoogleReply, type Me } from '@/lib/api';
import { Button } from '@/components/ui';
import { Field, FormError, Input, useAction } from '@/components/care';
import { AuthFrame, GOOGLE_KEY, GoogleButton, OtpBox, PasswordInput, useProviders } from '@/components/auth';

type Mode = 'password' | 'reset';

const idOk = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim()) || s.replace(/\D/g, '').length >= 10;

export default function Login() {
  const { t, lang } = useT();
  const { me, setMe } = useAuth();
  const router = useRouter();
  const providers = useProviders();
  const { busy, error, setError, run } = useAction();
  const [mode, setMode] = useState<Mode>('password');
  const [ident, setIdent] = useState(''); // email or mobile number
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const onError = useCallback((m: string | null) => setError(m), [setError]);

  useEffect(() => {
    if (me) router.replace(safeNext(ROLE_HOME[me.role]));
  }, [me, router]);

  function switchMode(m: Mode) {
    setMode(m);
    setCode('');
    setError(null);
  }
  function done(m: Me | undefined) {
    if (!m) return;
    setMe(m);
    router.replace(safeNext(ROLE_HOME[m.role]));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!idOk(ident)) return setError(t('auth.login.wrong'));
    const login = ident.trim();
    if (mode === 'password') return done(await run(() => api<Me>('/auth/login', { body: { login, password } }), { 401: 'auth.login.wrong', 422: 'auth.login.wrong' }));
    if (code.length !== 6) return setError(t('au.otp.wrong'));
    if (password.length < 8) return setError(t('auth.password.short'));
    done(await run(() => api<Me>('/auth/password/reset', { body: { phone: login, code, new: password } }), { 401: 'au.otp.wrong' }));
  }

  function onGoogle(r: GoogleReply) {
    if (r.status === 'logged_in') return done(r.me);
    try {
      sessionStorage.setItem(GOOGLE_KEY, JSON.stringify({ ticket: r.ticket, name: r.name, email: r.email, at: Date.now() }));
    } catch {}
    router.push(`/signup?google=1${lang === 'en' ? '' : `&lang=${lang}`}`);
  }

  const reset = mode === 'reset';

  return (
    <AuthFrame tab="login" title={reset ? t('au.reset.title') : t('au.welcome')} sub={reset ? t('au.reset.sub') : t('au.welcome.sub')}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('au.login.id')} hint={t('au.login.id.hint')}>
          <Input type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={ident} onChange={(e) => setIdent(e.target.value)} dir="ltr" required data-testid="login-id" />
        </Field>
        {mode === 'password' && (
          <Field label={t('auth.password')}>
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          </Field>
        )}
        {reset && <OtpBox phone={ident.trim()} purpose="reset" code={code} onCode={setCode} valid={idOk(ident)} onError={onError} />}
        {reset && (
          <Field label={t('auth.password')} hint={t('auth.password.hint')}>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" testid="new-password" />
          </Field>
        )}
        <FormError>{error}</FormError>
        {mode === 'password' ? (
          <Button type="submit" size="lg" full icon={LogIn} disabled={busy || !ident || !password} data-testid="login-submit">
            {t('auth.login.btn')}
          </Button>
        ) : (
          <Button type="submit" size="lg" full icon={KeyRound} disabled={busy || code.length !== 6 || password.length < 8} data-testid="login-submit">
            {t('au.reset.btn')}
          </Button>
        )}
        <p className="text-center">
          <button type="button" onClick={() => switchMode(reset ? 'password' : 'reset')} className="-my-2 min-h-[40px] text-[15px] font-semibold text-brand underline-offset-2 hover:underline" data-testid="forgot">
            {reset ? t('au.reg.back') : t('au.forgot')}
          </button>
        </p>
      </form>
      {providers?.google_client_id && !reset && <GoogleButton clientId={providers.google_client_id} onReply={onGoogle} onError={setError} />}
    </AuthFrame>
  );
}

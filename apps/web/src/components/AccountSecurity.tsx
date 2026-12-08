'use client';

// Profile sections: change password, log out everywhere, download my data, delete my account (DPDP Act 2023).
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Download, KeyRound, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Me } from '@/lib/api';
import { Banner, Button } from './ui';
import { Field, FormError, Input, Panel, useAction } from './care';

export function SecurityPanel() {
  const { t } = useT();
  const { setMe } = useAuth();
  const router = useRouter();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();

  async function change(e: React.FormEvent) {
    e.preventDefault();
    setDone(false);
    const m = await run(() => api<Me>('/auth/password', { body: { current: pw.current, new: pw.next } }), { 403: 'sec.pw.wrong', 422: 'sec.pw.weak' });
    if (m) (setMe(m), setDone(true), setPw({ current: '', next: '' }));
  }

  async function everywhere() {
    if (!confirm(t('sec.all.confirm'))) return;
    await run(() => api('/auth/logout-all', { method: 'POST' }));
    setMe(null);
    router.replace('/login');
  }

  return (
    <Panel title={<span className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-brand" />{t('sec.title')}</span>}>
      <form onSubmit={change} className="space-y-3">
        <p className="text-[15px] font-semibold">{t('sec.pw')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('sec.pw.current')}><Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} data-testid="pw-current" /></Field>
          <Field label={t('sec.pw.new')} hint={t('auth.password.hint')}><Input type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} data-testid="pw-new" /></Field>
        </div>
        <FormError>{error}</FormError>
        {done && <Banner>{t('sec.pw.done')}</Banner>}
        <Button type="submit" variant="secondary" icon={KeyRound} disabled={busy || !pw.current || pw.next.length < 8} data-testid="pw-save">{t('sec.pw')}</Button>
      </form>
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-[14px] text-ink-soft">{t('sec.all.sub')}</p>
        <Button className="mt-2" variant="ghost" icon={LogOut} onClick={everywhere} disabled={busy} data-testid="logout-all">{t('sec.all')}</Button>
      </div>
    </Panel>
  );
}

export function DataPanel() {
  const { t } = useT();
  const { setMe } = useAuth();
  const router = useRouter();
  const [del, setDel] = useState(false);
  const [pw, setPw] = useState('');
  const { busy, error, run } = useAction();

  async function download() {
    const data = await run(() => api('/auth/export'));
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `medimirror-my-data-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function remove() {
    if (!confirm(t('pd.delete.confirm'))) return;
    const ok = await run(() => api('/auth/me', { method: 'DELETE', body: { password: pw } }), { 403: 'sec.pw.wrong' });
    if (ok) {
      setMe(null);
      alert(t('pd.deleted'));
      router.replace('/');
    }
  }

  return (
    <Panel title={t('pd.title')}>
      <p className="text-[15px] text-ink-soft">{t('pd.sub')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" icon={Download} onClick={download} disabled={busy} data-testid="export">{t('pd.export')}</Button>
        <Button variant="ghost" icon={Trash2} onClick={() => setDel((d) => !d)} aria-expanded={del}>{t('pd.delete')}</Button>
      </div>
      {del && (
        <div className="mt-4 space-y-3 rounded-2xl border border-urgent-line bg-urgent-bg/60 p-4">
          <p className="text-[14px] text-ink">{t('pd.delete.sub')}</p>
          <Field label={t('pd.delete.pw')}><Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="delete-pw" /></Field>
          <Button variant="danger" icon={Trash2} onClick={remove} disabled={busy || !pw} data-testid="delete-account">{t('pd.delete.btn')}</Button>
        </div>
      )}
      <FormError>{error}</FormError>
      <p className="mt-4 flex flex-wrap gap-x-4 text-[13px] font-semibold">
        <Link href="/privacy" className="text-brand hover:underline">{t('lg.privacy')}</Link>
        <Link href="/terms" className="text-brand hover:underline">{t('lg.terms')}</Link>
        <Link href="/grievance" className="text-brand hover:underline">{t('lg.grievance')}</Link>
      </p>
    </Panel>
  );
}

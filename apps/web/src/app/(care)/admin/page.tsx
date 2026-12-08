'use client';

import { useState } from 'react';
import { Ban, Check, ClipboardCheck, Phone, ShieldCheck, Undo2 } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { api, type AdminStats, type Applicant } from '@/lib/api';
import { Button } from '@/components/ui';
import { Empty, FormError, Load, Panel, Tabs, Textarea, Title, fmtWhen, useAction, useApi } from '@/components/care';

type Tab = 'pending' | 'verified' | 'all';

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
      <p className="font-display text-3xl text-ink">{n}</p>
      <p className="mt-1 text-[13px] leading-snug text-ink-soft">{label}</p>
    </div>
  );
}

function ApplicantCard({ a, onChange }: { a: Applicant; onChange: () => void }) {
  const { t, lang } = useT();
  const [reject, setReject] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();

  const decide = async (approve: boolean) => {
    if (await run(() => api(`/admin/users/${a.id}/verify`, { body: { approve, note } }))) (setReject(false), setNote(''), onChange());
  };
  const suspend = async () => {
    if (!confirm(t('ad.suspend.confirm'))) return;
    if (await run(() => api(`/admin/users/${a.id}/suspend`, { method: 'POST' }))) onChange();
  };

  return (
    <article className="rounded-2xl border border-line bg-white p-4 shadow-card md:p-5" data-testid="applicant">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[17px] font-semibold text-ink">{a.name}</h2>
            <span className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand-deep">{t(`role.${a.role}` as TKey)}</span>
            {a.verified && <span className="flex items-center gap-1 rounded-full bg-low-bg px-2 py-0.5 text-xs font-semibold text-low"><ShieldCheck className="h-3.5 w-3.5" />{t('ad.tabs').split('|')[1]}</span>}
          </div>
          <p className="mt-0.5 text-sm text-ink-soft">
            <a href={`tel:${a.phone}`} className="inline-flex items-center gap-1 font-semibold text-brand" dir="ltr"><Phone className="h-3.5 w-3.5" />{a.phone}</a>
            {' · '}{t('ad.joined', { date: fmtWhen(a.created_at, lang, { day: 'numeric', month: 'short', year: 'numeric' }) })}
            {a.pincode && ` · ${a.pincode}`}
          </p>
          {a.address && <p className="mt-0.5 text-sm text-ink-soft">{a.address}</p>}
        </div>
      </div>
      {a.details && (
        <dl className="mt-3 grid gap-x-6 gap-y-1.5 rounded-xl bg-paper-light p-3 text-[14px] sm:grid-cols-2">
          {Object.entries(a.details).filter(([, v]) => v !== '' && v != null).map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="shrink-0 text-ink-faint">{k.replace(/_/g, ' ')}</dt>
              <dd className="min-w-0 break-words font-semibold text-ink" data-testid={`detail-${k}`}>{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-3 flex items-start gap-2 text-[14px] text-ink-soft">
        <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
        <span><b className="text-ink">{t('ad.check')}:</b> {a.check}</span>
      </p>
      {a.verify_note && !a.verified && <p className="mt-2 text-[14px] text-monitor">{t('c.rejected', { note: a.verify_note })}</p>}

      {reject && (
        <div className="mt-3">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('ad.reason')} aria-label={t('ad.reason')} data-testid="reject-note" />
        </div>
      )}
      <FormError>{error}</FormError>
      <div className="mt-3 flex flex-wrap gap-2">
        {!a.verified && !reject && <Button size="sm" icon={Check} onClick={() => decide(true)} disabled={busy} data-testid="approve">{t('ad.approve')}</Button>}
        {!reject ? (
          <Button size="sm" variant="secondary" icon={Undo2} onClick={() => setReject(true)} disabled={busy}>{t('ad.reject')}</Button>
        ) : (
          <>
            <Button size="sm" variant="secondary" icon={Undo2} onClick={() => decide(false)} disabled={busy || !note.trim()} data-testid="reject">{t('ad.reject')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setReject(false)}>{t('c.cancel')}</Button>
          </>
        )}
        <Button size="sm" variant="ghost" icon={Ban} onClick={suspend} disabled={busy}>{t('ad.suspend')}</Button>
      </div>
    </article>
  );
}

export default function AdminHome() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>('pending');
  const stats = useApi<AdminStats>('/admin/stats', 30000);
  const q = useApi<Applicant[]>(`/admin/applicants?status=${tab}`);
  const labels = t('ad.tabs').split('|');
  const statLabels = t('ad.stats').split('|');
  const s = stats.data;
  const active = s ? Object.values(s.users).reduce((x, n) => x + (n ?? 0), 0) : 0;

  return (
    <div className="space-y-5">
      <Title sub={t('ad.sub')}>{t('ad.title')}</Title>
      {s && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6" data-testid="admin-stats">
          {[active, s.pending, s.appointments_week, s.prescriptions_week, s.orders_week, s.deliveries_done].map((n, i) => (
            <Stat key={i} n={n} label={statLabels[i]} />
          ))}
        </div>
      )}
      <Panel>
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={(['pending', 'verified', 'all'] as Tab[]).map((k, i) => ({ key: k, label: labels[i], count: k === 'pending' ? s?.pending : undefined }))}
        />
        <Load q={q}>
          {(list) =>
            list.length ? (
              <div className="space-y-3">
                {list.map((a) => <ApplicantCard key={a.id} a={a} onChange={() => (q.reload(), stats.reload())} />)}
              </div>
            ) : (
              <Empty icon={ShieldCheck}>{t('ad.empty')}</Empty>
            )
          }
        </Load>
      </Panel>
    </div>
  );
}

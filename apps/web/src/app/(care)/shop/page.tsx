'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { Check, Inbox, Lock, MapPin, Send, Stethoscope, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type ShopRequest } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { Empty, Field, FormError, Input, Load, Status, Tabs, Title, fmtWhen, useAction, useApi } from '@/components/care';

function RequestCard({ r, onDone }: { r: ShopRequest; onDone: (replied: boolean) => void }) {
  const { t, lang } = useT();
  const { me } = useAuth();
  const open = r.status === 'pending' || r.status === 'responded';
  const [have, setHave] = useState<Record<string, boolean>>(() => (r.status === 'pending' ? {} : r.available));
  const [price, setPrice] = useState(r.total_price != null ? String(r.total_price) : '');
  const [note, setNote] = useState(r.note);
  const { busy, error, run } = useAction();
  const count = r.items.filter((i) => have[i.id]).length;

  async function reply() {
    const ok = await run(() => api(`/shop/requests/${r.id}/respond`, { body: { available: have, total_price: price ? Number(price) : null, note } }));
    if (ok) onDone(true);
  }
  async function decline() {
    if (await run(() => api(`/shop/requests/${r.id}/decline`, { body: {} }))) onDone(false);
  }

  return (
    <article className="rounded-2xl border border-line bg-white p-4 shadow-card md:p-5" data-testid="shop-request">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 font-semibold text-ink"><MapPin className="h-4 w-4 text-ink-faint" />{t('sh.from', { patient: r.patient, area: r.area || '—', km: r.distance_km })}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-soft"><Stethoscope className="h-3.5 w-3.5" />{t('sh.doctor', { name: r.doctor })} · {fmtWhen(r.rx_created_at, lang)}</p>
        </div>
        <Status status={r.status} />
      </div>

      <p className="mb-1 mt-4 text-sm font-semibold">{open ? t('sh.tick') : t('or.medicines', { n: r.items.length })}</p>
      <ul className="space-y-1.5">
        {r.items.map((i) => (
          <li key={i.id}>
            <label className={clsx('flex items-start gap-3 rounded-xl border p-3 transition', have[i.id] ? 'border-low-line bg-low-bg/50' : 'border-line', open && 'cursor-pointer hover:border-ink-faint')}>
              <input type="checkbox" disabled={!open} checked={!!have[i.id]} onChange={(e) => setHave({ ...have, [i.id]: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-low" data-testid="stock" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{i.name}</span> <span className="text-ink-soft">{i.strength} {i.form}</span>
                <span className="block text-sm text-ink-soft">{[i.dose, i.days ? `${i.days} ${t('rx.days')}` : '', i.quantity].filter(Boolean).join(' · ')}</span>
                {i.restricted && <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-monitor"><Lock className="h-3 w-3" />{t('rx.restricted')}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>

      {open && me?.verified ? (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
            <Field label={t('sh.price')}><Input type="number" min={0} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} dir="ltr" data-testid="price" /></Field>
            <Field label={t('sh.note')}><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
          </div>
          <FormError>{error}</FormError>
          <div className="flex flex-wrap gap-2">
            <Button icon={Send} onClick={reply} disabled={busy || !count} data-testid="reply">{t('sh.reply')} ({count}/{r.items.length})</Button>
            <Button variant="ghost" icon={X} onClick={decline} disabled={busy}>{t('sh.decline')}</Button>
          </div>
        </div>
      ) : (
        r.total_price != null && <p className="mt-3 font-semibold">{t('rx.total', { n: r.total_price })}</p>
      )}
    </article>
  );
}

export default function ShopRequests() {
  const { t } = useT();
  const { me } = useAuth();
  const [tab, setTab] = useState<'open' | 'answered'>('open');
  const list = useApi<ShopRequest[]>(`/shop/requests?status=${tab}`, 12000);
  const [replied, setReplied] = useState(false);
  return (
    <>
      <Title sub={me?.shop?.shop_name}>{t('sh.title')}</Title>
      <div className="mb-4 flex items-start gap-2 text-sm text-ink-soft"><Check className="mt-0.5 h-4 w-4 shrink-0 text-low" />{t('sh.privacy')}</div>
      <Tabs value={tab} onChange={setTab} items={[{ key: 'open', label: t('sh.open'), count: tab === 'open' ? list.data?.length : undefined }, { key: 'answered', label: t('sh.answered') }]} />
      {replied && <div className="mb-4"><Banner>{t('sh.replied')}</Banner></div>}
      <Load q={list}>
        {(l) => (l.length ? <div className="space-y-4">{l.map((r) => <RequestCard key={r.id} r={r} onDone={(ok) => (setReplied(ok), list.reload())} />)}</div> : <Empty icon={Inbox}>{t('sh.empty')}</Empty>)}
      </Load>
    </>
  );
}

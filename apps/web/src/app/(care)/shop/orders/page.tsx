'use client';

import { useState } from 'react';
import { Bike, Package, PackageCheck, Phone, Store } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Order } from '@/lib/api';
import { Button } from '@/components/ui';
import { Empty, FormError, Input, Load, Money, Status, Title, fmtWhen, useAction, useApi } from '@/components/care';

function ShopOrder({ o, onChange }: { o: Order; onChange: () => void }) {
  const { t, lang } = useT();
  const { me } = useAuth();
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();
  const waitingPartner = o.mode === 'delivery' && o.status === 'ready' && !o.delivery?.partner;

  async function ready() {
    if (await run(() => api(`/orders/${o.id}/ready`, { body: {} }))) onChange();
  }
  async function handover() {
    if (await run(() => api(`/orders/${o.id}/handover`, { body: { code } }))) (setCode(''), onChange());
  }

  return (
    <article id={o.id} className="rounded-2xl border border-line bg-white p-4 shadow-card md:p-5" data-testid="shop-order">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 font-semibold">
            {o.mode === 'delivery' ? <Bike className="h-4 w-4 text-brand" /> : <Store className="h-4 w-4 text-brand" />}
            {o.patient?.name} · {t(`or.mode.${o.mode}`)}
          </p>
          <p className="mt-0.5 text-sm text-ink-soft">{fmtWhen(o.created_at, lang)}{o.patient?.pincode && ` · PIN ${o.patient.pincode}`}</p>
        </div>
        <div className="flex items-center gap-2">
          <Status status={o.status} />
          {o.patient?.phone && <Button href={`tel:${o.patient.phone}`} size="sm" variant="ghost" icon={Phone}>{t('c.call')}</Button>}
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line rounded-xl border border-line px-3">
        {o.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-2 text-[15px]"><span className="font-medium">{i.name} <span className="text-ink-soft">{i.strength}</span></span><span className="text-ink-soft">{i.quantity}</span></li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-ink-soft">{t('or.total')}: <b className="text-ink"><Money n={o.medicine_total} /></b> · {t(`pay.${o.payment}`)}</p>
      {o.delivery?.partner && <p className="mt-1 text-sm text-ink-soft">{t('or.partner', { name: o.delivery.partner })}</p>}

      <FormError>{error}</FormError>
      {me?.verified && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {o.status === 'placed' && <Button icon={PackageCheck} onClick={ready} disabled={busy} data-testid="mark-ready">{t('sh.order.ready')}</Button>}
          {waitingPartner && <p className="text-sm font-medium text-monitor">{t('sh.order.wait_partner')}</p>}
          {o.status === 'ready' && !waitingPartner && (
            <>
              <label className="block">
                <span className="mb-1 block text-sm font-semibold">{o.mode === 'delivery' ? t('sh.order.code_partner') : t('sh.order.code')}</span>
                <Input inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-32 text-center text-lg tracking-[.3em]" dir="ltr" data-testid="handover-code" />
              </label>
              <Button onClick={handover} disabled={busy || code.length !== 4} data-testid="handover">{t('sh.order.handover')}</Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

export default function ShopOrders() {
  const { t } = useT();
  const list = useApi<Order[]>('/orders', 12000);
  return (
    <>
      <Title>{t('sh.orders')}</Title>
      <Load q={list}>
        {(l) => (l.length ? <div className="space-y-4">{l.map((o) => <ShopOrder key={o.id} o={o} onChange={list.reload} />)}</div> : <Empty icon={Package}>{t('sh.order.empty')}</Empty>)}
      </Load>
    </>
  );
}

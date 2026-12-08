'use client';

import { useParams } from 'next/navigation';
import { Bike, Navigation, Phone, Store, XCircle } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, mapsUrl, type Order } from '@/lib/api';
import { Button } from '@/components/ui';
import { FormError, Load, Money, Panel, Title, useAction, useApi } from '@/components/care';
import { Code, OrderSteps } from '@/components/OrderBits';

export default function PatientOrder() {
  const { id } = useParams<{ id: string }>();
  const { t } = useT();
  const q = useApi<Order>(`/orders/${id}`, 10000);
  const { busy, error, run } = useAction();

  async function cancel() {
    if (!confirm(t('or.cancel.confirm'))) return;
    if (await run(() => api(`/orders/${id}/cancel`, { body: {} }))) q.reload();
  }

  return (
    <Load q={q}>
      {(o) => {
        const maps = mapsUrl(o.shop.lat, o.shop.lng);
        const active = o.status !== 'completed' && o.status !== 'cancelled';
        return (
          <div className="space-y-4">
            <Title sub={t(`or.mode.${o.mode}`)}>{o.shop.name}</Title>
            <Panel><OrderSteps o={o} /></Panel>

            {active && o.pickup_code && <Code label={t('or.pickup_code')} code={o.pickup_code} />}
            {active && o.delivery_code && <Code label={t('or.delivery_code')} code={o.delivery_code} />}

            {o.delivery?.partner && (
              <Panel>
                <div className="flex items-center gap-3">
                  <Bike className="h-6 w-6 text-brand" />
                  <p className="flex-1 font-semibold">{t('or.partner', { name: o.delivery.partner })}</p>
                  {o.delivery.partner_phone && <Button href={`tel:${o.delivery.partner_phone}`} size="sm" variant="secondary" icon={Phone}>{t('c.call')}</Button>}
                </div>
              </Panel>
            )}

            <Panel title={t('or.shop')}>
              <div className="flex flex-wrap items-center gap-3">
                <Store className="h-5 w-5 text-ink-soft" />
                <p className="flex-1">{o.shop.name}{o.shop.address && `, ${o.shop.address}`}{o.shop.pincode && ` · ${o.shop.pincode}`}</p>
                <Button href={`tel:${o.shop.phone}`} size="sm" variant="secondary" icon={Phone}>{t('c.call')}</Button>
                {maps && o.mode === 'pickup' && <a href={maps} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><Navigation className="h-4 w-4" />{t('c.directions')}</a>}
              </div>
            </Panel>

            <Panel title={t('or.medicines', { n: o.item_count })}>
              <ul className="divide-y divide-line">
                {o.items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 py-2.5"><span className="font-medium">{i.name} <span className="text-ink-soft">{i.strength}</span></span><span className="text-ink-soft">{i.quantity}</span></li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1 border-t border-line pt-3 text-[15px]">
                <div className="flex justify-between"><dt className="text-ink-soft">{t('or.total')}</dt><dd className="font-semibold">{o.medicine_total != null ? <Money n={o.medicine_total} /> : t('rx.no_price')}</dd></div>
                {o.mode === 'delivery' && <div className="flex justify-between"><dt className="text-ink-soft">{t('or.fee')}</dt><dd className="font-semibold"><Money n={o.delivery_fee} /></dd></div>}
                <div className="flex justify-between"><dt className="text-ink-soft">{t('rx.pay')}</dt><dd className="font-semibold">{t(`pay.${o.payment}`)}</dd></div>
              </dl>
            </Panel>
            <FormError>{error}</FormError>
            {(o.status === 'placed' || o.status === 'ready') && <Button variant="danger" icon={XCircle} onClick={cancel} disabled={busy}>{t('or.cancel')}</Button>}
          </div>
        );
      }}
    </Load>
  );
}

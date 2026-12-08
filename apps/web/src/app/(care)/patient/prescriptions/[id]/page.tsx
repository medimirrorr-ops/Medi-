'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Bike, FileText, Loader2, MapPin, Radar, Store, Wallet } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, deliveryFee, type Offer, type Order, type Prescription } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { Field, FormError, Input, Load, Panel, Title, fmtWhen, useAction, useApi } from '@/components/care';
import { RxItems } from '@/components/RxItems';
import { RxActions, RxSheet } from '@/components/RxSheet';

function OfferCard({ o, rx, onOrdered }: { o: Offer; rx: Prescription; onOrdered: (id: string) => void }) {
  const { t } = useT();
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'pickup' | 'delivery'>('pickup');
  const [address, setAddress] = useState(me?.address ?? '');
  const [payment, setPayment] = useState<'cash' | 'upi'>('cash');
  const { busy, error, run } = useAction();
  const total = rx.items.length;
  const restricted = rx.items.some((i) => i.restricted && o.available[i.id]);
  const fee = deliveryFee(o.distance_km);

  async function order() {
    const r = await run(() => api<Order>('/orders', { body: { request_id: o.id, mode, address, payment } }));
    if (r) onOrdered(r.id);
  }

  return (
    <article className={clsx('rounded-2xl border bg-white p-4 shadow-card', o.all_available ? 'border-low-line' : 'border-line')} data-testid="offer">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-paper-light"><Store className="h-5 w-5 text-ink-soft" /></div>
          <div>
            <p className="font-semibold text-ink">{o.shop.name}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-ink-soft">
              <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{t('pt.find.away', { km: o.distance_km })}</span>
              {o.shop.hours && <span>{o.shop.hours}</span>}
            </p>
          </div>
        </div>
        <div className="text-end">
          <p className={clsx('text-sm font-semibold', o.all_available ? 'text-low' : 'text-monitor')}>
            {o.all_available ? t('rx.has_all', { total }) : t('rx.has_some', { n: o.available_count, total })}
          </p>
          <p className="mt-0.5 text-lg font-semibold">{o.total_price != null ? t('rx.total', { n: o.total_price }) : <span className="text-sm text-ink-soft">{t('rx.no_price')}</span>}</p>
        </div>
      </div>
      {o.note && <p className="mt-3 rounded-xl bg-paper-light px-3 py-2 text-sm text-ink-soft">“{o.note}”</p>}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-semibold text-brand">{t('or.medicines', { n: o.available_count })}</summary>
        <RxItems items={rx.items} available={o.available} />
      </details>

      {!open ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" icon={Store} onClick={() => (setMode('pickup'), setOpen(true))} disabled={!o.available_count} data-testid="choose-pickup">{t('rx.pickup')}</Button>
          <Button size="sm" variant="secondary" icon={Bike} onClick={() => (setMode('delivery'), setOpen(true))} disabled={!o.available_count || restricted} data-testid="choose-delivery">
            {t('rx.delivery', { fee })}
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-3 rounded-xl border border-line bg-paper-light p-3.5">
          <p className="font-semibold">{mode === 'pickup' ? t('rx.pickup') : t('rx.delivery', { fee })}</p>
          {mode === 'delivery' && (
            <Field label={t('rx.address')}>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} data-testid="order-address" />
            </Field>
          )}
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold"><Wallet className="h-4 w-4" />{t('rx.pay')}</p>
            <div className="flex gap-2">
              {(['cash', 'upi'] as const).map((p) => (
                <button key={p} type="button" onClick={() => setPayment(p)} className={clsx('rounded-full border px-4 py-1.5 text-sm font-semibold', payment === p ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white')}>
                  {t(`pay.${p}`)}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-soft">{t('rx.pay.note')}</p>
          </div>
          <FormError>{error}</FormError>
          <div className="flex gap-2">
            <Button onClick={order} disabled={busy || (mode === 'delivery' && address.trim().length < 5)} data-testid="confirm-order">{t('rx.confirm')}</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>{t('c.cancel')}</Button>
          </div>
        </div>
      )}
      {restricted && <p className="mt-2 text-xs text-monitor">{t('rx.delivery.blocked')}</p>}
    </article>
  );
}

export default function PatientPrescription() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useT();
  const router = useRouter();
  const q = useApi<Prescription>(`/prescriptions/${id}`, 10000);
  const { busy, error, run } = useAction();

  async function wider() {
    const r = await run(() => api(`/prescriptions/${id}/broadcast`, { body: {} }));
    if (r) q.reload();
  }

  return (
    <Load q={q}>
      {(rx) => (
        <div className="space-y-4">
          <RxSheet rx={rx} />
          <div className="space-y-4 print:hidden">
          <Title sub={`${rx.doctor.facility} · ${fmtWhen(rx.created_at, lang)}`} action={<RxActions rx={rx} />}>{t('rx.from', { name: rx.doctor.name })}</Title>

          <Panel title={t('or.medicines', { n: rx.items.length })} action={rx.has_file && (
            <a href={`/api/v1/prescriptions/${rx.id}/file`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-semibold text-brand"><FileText className="h-4 w-4" />{t('rx.file')}</a>
          )}>
            <RxItems items={rx.items} />
            {(rx.diagnosis_note || rx.advice) && (
              <dl className="mt-3 space-y-3 border-t border-line pt-3 text-[15px]">
                {rx.diagnosis_note && (<div><dt className="text-sm font-semibold text-ink-soft">{t('rx.note')}</dt><dd className="mt-0.5 whitespace-pre-line">{rx.diagnosis_note}</dd></div>)}
                {rx.advice && (<div><dt className="text-sm font-semibold text-ink-soft">{t('rx.advice')}</dt><dd className="mt-0.5 whitespace-pre-line">{rx.advice}</dd></div>)}
              </dl>
            )}
          </Panel>

          {rx.order_id ? (
            <Banner>
              {t('rx.ordered')}{' '}
              <Link href={`/patient/orders/${rx.order_id}`} className="font-semibold underline underline-offset-2" data-testid="see-order">{t('rx.see_order')}</Link>
            </Banner>
          ) : (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{t('rx.offers')}</h2>
                {!!rx.shops_reached && <p className="text-sm text-ink-soft" data-testid="reached">{t('rx.reached', { n: rx.shops_reached, km: rx.radius_km })}</p>}
              </div>
              {rx.offers?.length ? (
                rx.offers.map((o) => <OfferCard key={o.id} o={o} rx={rx} onOrdered={(oid) => router.push(`/patient/orders/${oid}`)} />)
              ) : (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-paper-light p-5 text-ink-soft">
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
                  {rx.shops_reached ? t('rx.waiting') : t('rx.no_location')}
                </div>
              )}
              <FormError>{error}</FormError>
              {rx.next_radius_km && (
                <Button variant="secondary" size="sm" icon={Radar} onClick={wider} disabled={busy} data-testid="wider">
                  {t('rx.wider', { km: rx.next_radius_km })}
                </Button>
              )}
            </section>
          )}
          </div>
        </div>
      )}
    </Load>
  );
}

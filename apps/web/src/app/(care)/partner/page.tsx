'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { Bike, CheckCircle2, Home, MapPin, Navigation, Phone, Power, ShieldCheck, Store } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, mapsUrl, type Job, type Jobs } from '@/lib/api';
import { Banner, Button } from '@/components/ui';
import { Empty, FormError, Input, Load, Panel, Title, useAction, useApi } from '@/components/care';
import { Code } from '@/components/OrderBits';

function ActiveJob({ j, onDone }: { j: Job; onDone: (fee: number) => void }) {
  const { t } = useT();
  const [code, setCode] = useState('');
  const { busy, error, run } = useAction();
  const o = j.order!;
  const shopMap = mapsUrl(j.pickup.lat, j.pickup.lng);
  const dropMap = mapsUrl(o.drop?.lat, o.drop?.lng);
  const picked = j.status === 'picked_up';

  async function deliver() {
    if (await run(() => api(`/orders/${o.id}/deliver`, { body: { code } }))) onDone(j.fee);
  }

  return (
    <article className="space-y-4 rounded-2xl border-2 border-brand bg-white p-4 shadow-lift md:p-5" data-testid="active-job">
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-semibold">{t('pa.earn', { n: j.fee })}</p>
        <span className="text-sm text-ink-soft">{t('pa.trip', { km: j.distance_km })}</span>
      </div>
      <ol className="space-y-4">
        <li className={clsx('flex gap-3', picked && 'opacity-60')}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">1</span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="flex items-center gap-1.5 font-semibold"><Store className="h-4 w-4" />{j.pickup.shop}{o.shop.address && `, ${o.shop.address}`}</p>
            <div className="flex flex-wrap gap-2">
              {shopMap && <Button href={shopMap} size="sm" variant="secondary" icon={Navigation}>{t('c.directions')}</Button>}
              <Button href={`tel:${o.shop.phone}`} size="sm" variant="secondary" icon={Phone}>{t('c.call')}</Button>
            </div>
            {!picked && o.pickup_code && <Code label={t('pa.step1')} code={o.pickup_code} />}
          </div>
        </li>
        <li className="flex gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">2</span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-sm text-ink-soft">{t('pa.step2')}</p>
            <p className="flex items-start gap-1.5 font-semibold"><Home className="mt-0.5 h-4 w-4 shrink-0" />{o.drop?.name}, {o.drop?.address}{o.drop?.pincode && ` · ${o.drop.pincode}`}</p>
            <div className="flex flex-wrap gap-2">
              {dropMap && <Button href={dropMap} size="sm" variant="secondary" icon={Navigation}>{t('c.directions')}</Button>}
              {o.drop?.phone && <Button href={`tel:${o.drop.phone}`} size="sm" variant="secondary" icon={Phone}>{t('c.call')}</Button>}
            </div>
            {picked && (
              <div className="flex flex-wrap items-end gap-2 pt-1">
                <label className="block">
                  <span className="mb-1 block text-sm font-semibold">{t('pa.code')}</span>
                  <Input inputMode="numeric" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="w-32 text-center text-lg tracking-[.3em]" dir="ltr" data-testid="deliver-code" />
                </label>
                <Button icon={CheckCircle2} onClick={deliver} disabled={busy || code.length !== 4} data-testid="deliver">{t('pa.deliver')}</Button>
              </div>
            )}
          </div>
        </li>
      </ol>
      <FormError>{error}</FormError>
    </article>
  );
}

export default function PartnerJobs() {
  const { t } = useT();
  const { me, refresh } = useAuth();
  const q = useApi<Jobs>('/jobs', 10000);
  const { busy, error, run } = useAction();
  const [done, setDone] = useState<number | null>(null);

  async function toggle(available: boolean) {
    if (await run(() => api('/auth/me', { method: 'PATCH', body: { available } }))) (refresh(), q.reload());
  }
  async function accept(id: string) {
    if (await run(() => api(`/jobs/${id}/accept`, { body: {} }), { 409: 'pa.taken' })) q.reload();
    else q.reload();
  }

  return (
    <Load q={q}>
      {(j) => (
        <div className="space-y-5">
          <Title>{t('pa.title')}</Title>
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className={clsx('flex h-11 w-11 items-center justify-center rounded-full', j.available ? 'bg-low text-white' : 'bg-line text-ink-faint')}><Power className="h-5 w-5" /></span>
                <div>
                  <p className="font-semibold">{j.available ? t('pa.on') : t('pa.off')}</p>
                  <p className="text-sm text-ink-soft">{t('pa.available')}</p>
                </div>
              </div>
              <Button variant={j.available ? 'secondary' : 'primary'} onClick={() => toggle(!j.available)} disabled={busy || !me?.verified} data-testid="duty">
                {j.available ? t('pa.off') : t('pa.on')}
              </Button>
            </div>
          </Panel>
          <p className="flex items-start gap-2 text-sm text-ink-soft"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-low" />{t('pa.privacy')}</p>
          <FormError>{error}</FormError>
          {done !== null && <Banner>{t('pa.delivered', { n: done })}</Banner>}
          {!j.has_location && <Banner tone="warn"><Link href="/profile" className="underline underline-offset-2">{t('pa.no_location')}</Link></Banner>}

          {!!j.mine.length && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">{t('pa.mine')}</h2>
              {j.mine.map((x) => <ActiveJob key={x.id} j={x} onDone={(fee) => (setDone(fee), q.reload())} />)}
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{t('pa.open')}</h2>
            {!j.available ? (
              <Empty icon={Bike}>{t('pa.off.sub')}</Empty>
            ) : j.open.length ? (
              j.open.map((x) => (
                <article key={x.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-card" data-testid="open-job">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t('pa.job', { shop: x.pickup.shop, pin: x.pickup.pincode ?? '—', drop: x.drop.pincode ?? '—' })}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-soft">
                      {x.pickup.km_from_you != null && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{t('pa.from_you', { km: x.pickup.km_from_you })}</span>}
                      <span>{t('pa.trip', { km: x.distance_km })}</span>
                      <span>{t('pa.items', { n: x.items })}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-lg font-semibold text-low">₹{x.fee}</span>
                    <Button onClick={() => accept(x.id)} disabled={busy} data-testid="accept">{t('pa.accept')}</Button>
                  </div>
                </article>
              ))
            ) : (
              <Empty icon={Bike}>{t('pa.open.empty')}</Empty>
            )}
          </section>
        </div>
      )}
    </Load>
  );
}

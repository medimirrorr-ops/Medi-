'use client';

import { Wallet } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Earnings } from '@/lib/api';
import { Empty, Load, Panel, Title, fmtWhen, useApi } from '@/components/care';

export default function PartnerEarnings() {
  const { t, lang } = useT();
  const q = useApi<Earnings>('/partner/earnings', 30000);
  return (
    <>
      <Title sub={t('pa.earn.note')}>{t('pa.earn.title')}</Title>
      <Load q={q}>
        {(e) => (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3" data-testid="earnings">
              {([['pa.earn.today', e.today], ['pa.earn.week', e.week], ['pa.earn.total', e.total]] as const).map(([k, v]) => (
                <div key={k} className="rounded-2xl border border-line bg-white p-4 text-center shadow-card">
                  <p className="text-sm text-ink-soft">{t(k)}</p>
                  <p className="mt-1 font-display text-3xl text-ink">₹{v}</p>
                </div>
              ))}
            </div>
            <Panel title={t('pa.earn.recent')} action={<span className="text-sm text-ink-soft">{t('pa.earn.count', { n: e.count })}</span>}>
              {e.recent.length ? (
                <ul className="divide-y divide-line">
                  {e.recent.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-medium">{r.shop}</p>
                        <p className="text-sm text-ink-soft">{fmtWhen(r.delivered_at, lang)} · {t('pa.trip', { km: r.distance_km })}</p>
                      </div>
                      <span className="font-semibold text-low">+₹{r.fee}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty icon={Wallet}>{t('c.none')}</Empty>
              )}
            </Panel>
          </div>
        )}
      </Load>
    </>
  );
}

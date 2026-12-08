'use client';

import { Package } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Order } from '@/lib/api';
import { Empty, Load, Title, useApi } from '@/components/care';
import { OrderRow } from '@/components/OrderBits';

export default function PatientOrders() {
  const { t } = useT();
  const list = useApi<Order[]>('/orders', 15000);
  return (
    <>
      <Title>{t('or.title')}</Title>
      <Load q={list}>
        {(l) => (l.length ? <div className="space-y-3">{l.map((o) => <OrderRow key={o.id} o={o} href={`/patient/orders/${o.id}`} />)}</div> : <Empty icon={Package}>{t('or.empty')}</Empty>)}
      </Load>
    </>
  );
}

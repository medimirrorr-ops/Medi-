'use client';

// Admin: questions and complaints sent from the Support page and the app. Reply (the person is notified) or close.
import { useState } from 'react';
import { MessageSquareText, SendHorizontal, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, type Ticket } from '@/lib/api';
import { Button } from '@/components/ui';
import { Empty, FormError, Load, Tabs, Textarea, Title, fmtWhen, useAction, useApi } from '@/components/care';

type Filter = 'open' | 'answered' | 'closed' | 'all';
const FILTERS: Filter[] = ['open', 'answered', 'closed', 'all'];
const CATS = ['account', 'booking', 'medicines', 'delivery', 'skin_check', 'privacy', 'grievance', 'other'];

function TicketCard({ x, onDone }: { x: Ticket; onDone: () => void }) {
  const { t, lang } = useT();
  const [reply, setReply] = useState(x.reply);
  const { busy, error, run } = useAction();
  const cats = t('sp.categories').split('|');
  async function send(status: 'answered' | 'closed') {
    if (await run(() => api(`/admin/support/${x.id}`, { body: { reply, status } }))) onDone();
  }
  return (
    <li className="rounded-2xl border border-line bg-white p-4 shadow-card" data-testid="ticket">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className={x.category === 'grievance' ? 'rounded-full bg-urgent-bg px-2 py-0.5 font-semibold text-urgent' : 'font-semibold text-ink-soft'}>{cats[CATS.indexOf(x.category)] ?? x.category}</span>
        <span className="text-ink-faint" dir="ltr">{x.id} · {fmtWhen(x.created_at, lang)}</span>
      </div>
      <p className="mt-2 font-semibold text-ink">{x.name} <span className="font-normal text-ink-soft" dir="ltr">· {x.contact}</span></p>
      <p className="mt-1 whitespace-pre-line text-[15px] text-ink">{x.message}</p>
      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-semibold text-ink">{t('ps.tickets.write')}</span>
        <Textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={3000} data-testid="ticket-reply-input" />
      </label>
      <FormError>{error}</FormError>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" icon={SendHorizontal} disabled={busy || reply.trim().length < 2} onClick={() => send('answered')} data-testid="ticket-send">{t('ps.tickets.send')}</Button>
        {x.status !== 'closed' && <Button size="sm" variant="ghost" icon={X} disabled={busy} onClick={() => send('closed')}>{t('ps.tickets.close')}</Button>}
      </div>
    </li>
  );
}

export default function AdminSupport() {
  const { t } = useT();
  const [filter, setFilter] = useState<Filter>('open');
  const q = useApi<Ticket[]>(`/admin/support?status=${filter}`, 30000);
  const names = t('ps.tickets.filter').split('|');
  return (
    <>
      <Title>{t('ps.tickets')}</Title>
      <Tabs value={filter} onChange={setFilter} items={FILTERS.map((f, i) => ({ key: f, label: names[i] }))} />
      <Load q={q}>
        {(rows) =>
          rows.length ? (
            <ul className="space-y-3">{rows.map((x) => <TicketCard key={x.id + x.status} x={x} onDone={q.reload} />)}</ul>
          ) : (
            <Empty icon={MessageSquareText}>{t('ps.tickets.none')}</Empty>
          )
        }
      </Load>
    </>
  );
}

'use client';

// Help and support inside the app: write to the MediMirror team (a ticket in the database) and see the replies.
import { LifeBuoy, Phone } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { TICKET_STATUS, type Ticket } from '@/lib/api';
import { Empty, Load, Panel, Title, fmtWhen, useApi } from '@/components/care';
import { SupportForm } from '@/components/marketing/SiteForms';

const CATS = ['account', 'booking', 'medicines', 'delivery', 'skin_check', 'privacy', 'grievance', 'other'];

export default function Help() {
  const { t, lang } = useT();
  const { me } = useAuth();
  const mine = useApi<Ticket[]>('/support/mine');
  const status = t('ps.ticket.status').split('|');
  const cats = t('sp.categories').split('|');
  return (
    <>
      <Title sub={t('sp.lead')}>{t('ps.support')}</Title>
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Panel title={t('sp.form.t')}>
          <SupportForm
            initial={me ? { name: me.name, contact: me.phone } : undefined}
            onSent={() => mine.reload()}
            labels={{
              name: t('sp.name'), contact: t('sp.contact'), contactHint: t('sp.contact.hint'), category: t('sp.category'), categories: t('sp.categories'),
              message: t('sp.message'), messageHint: t('sp.message.hint'), send: t('sp.send'), done: t('sp.done'), error: t('sp.error'),
            }}
          />
        </Panel>
        <div className="space-y-5">
          <div className="rounded-2xl border border-urgent-line bg-urgent-bg p-5">
            <p className="flex items-center gap-2 font-semibold text-ink"><Phone className="h-5 w-5 text-urgent" /> {t('sp.urgent.t')}</p>
            <p className="mt-1.5 text-[14px] leading-relaxed text-ink-soft">{t('sp.urgent.d')}</p>
          </div>
          <Panel title={t('ps.tickets.mine')}>
            <Load q={mine}>
              {(rows) =>
                rows.length ? (
                  <ul className="divide-y divide-line" data-testid="my-tickets">
                    {rows.map((x) => (
                      <li key={x.id} className="py-3" data-testid="my-ticket">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                          <span className="font-semibold text-ink-soft">{cats[CATS.indexOf(x.category)] ?? x.category} · {fmtWhen(x.created_at, lang, { day: 'numeric', month: 'short' })}</span>
                          <span className={x.status === 'answered' ? 'font-semibold text-low' : 'text-ink-faint'}>{status[TICKET_STATUS.indexOf(x.status)]}</span>
                        </div>
                        <p className="mt-1 line-clamp-3 text-[15px] text-ink">{x.message}</p>
                        {x.reply && (
                          <div className="mt-2 rounded-xl bg-brand-tint/60 p-3 text-[14px] text-ink" data-testid="ticket-reply">
                            <p className="text-[12px] font-semibold uppercase tracking-wide text-brand-deep">{t('ps.ticket.reply')}</p>
                            <p className="mt-1 whitespace-pre-line">{x.reply}</p>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty icon={LifeBuoy}>{t('ps.tickets.empty')}</Empty>
                )
              }
            </Load>
          </Panel>
        </div>
      </div>
    </>
  );
}

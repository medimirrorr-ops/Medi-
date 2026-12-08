'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useEffect } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { en } from '@/i18n/en';
import { api, type Notice } from '@/lib/api';
import { Button } from '@/components/ui';
import { Empty, Load, Title, fmtWhen, useApi } from '@/components/care';

export default function Notifications() {
  const { t, lang } = useT();
  const q = useApi<{ unread: number; items: Notice[] }>('/notifications', 15000);

  // Opening the inbox marks everything read (the badge clears on the next poll).
  useEffect(() => {
    if (q.data?.unread) {
      const id = setTimeout(() => api('/notifications/read', { body: {} }).catch(() => {}), 2500);
      return () => clearTimeout(id);
    }
  }, [q.data?.unread]);

  const text = (n: Notice) => {
    const key = `n.${n.kind}` as TKey;
    if (!(key in en)) return n.kind;
    const d = { ...n.data };
    if (d.start_at) d.time = fmtWhen(d.start_at, lang);
    if (d.mode) d.mode = t(`or.mode.${d.mode}` as TKey);
    return t(key, d);
  };

  return (
    <>
      <Title action={!!q.data?.unread && <Button variant="secondary" size="sm" icon={CheckCheck} onClick={async () => (await api('/notifications/read', { body: {} }), q.reload())}>{t('c.mark_read')}</Button>}>
        {t('c.notifications')}
      </Title>
      <Load q={q}>
        {(d) =>
          d.items.length ? (
            <ul className="space-y-2">
              {d.items.map((n) => (
                <li key={n.id}>
                  <Link href={n.link || '#'} className={clsx('flex items-start gap-3 rounded-2xl border p-4 transition hover:shadow-card', n.read ? 'border-line bg-white' : 'border-brand-soft bg-brand-tint/50')} data-testid="notice">
                    <span className={clsx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] text-ink">{text(n)}</span>
                      <span className="mt-0.5 block text-xs text-ink-faint">{fmtWhen(n.created_at, lang)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={Bell}>{t('n.empty')}</Empty>
          )
        }
      </Load>
    </>
  );
}

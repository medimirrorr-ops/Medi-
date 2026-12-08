'use client';

import { useT } from '@/lib/i18n';
import type { AuditEntry } from '@/lib/api';
import { Load, Panel, Title, fmtWhen, useApi } from '@/components/care';

export default function AdminAudit() {
  const { t, lang } = useT();
  const q = useApi<AuditEntry[]>('/admin/audit?limit=200', 30000);
  return (
    <div className="space-y-5">
      <Title sub={t('ad.audit.sub')}>{t('ad.audit')}</Title>
      <Panel>
        <Load q={q}>
          {(rows) => (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-start text-[14px]">
                <tbody className="divide-y divide-line">
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap py-2.5 pe-4 text-ink-soft">{fmtWhen(r.at, lang)}</td>
                      <td className="py-2.5 pe-4 font-semibold">{r.actor}</td>
                      <td className="py-2.5 pe-4"><code className="rounded bg-paper px-1.5 py-0.5 text-[13px]">{r.action}</code></td>
                      <td className="py-2.5 text-ink-faint" dir="ltr">{r.entity} {r.entity_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Load>
      </Panel>
    </div>
  );
}

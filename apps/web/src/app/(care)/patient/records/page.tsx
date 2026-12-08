'use client';

// Health records: the skin checks the patient chose to save to their account (photo, outcome, date). Only the
// patient and the doctors they book with the scan attached can open a photo. Each scan can be renamed, given a note,
// or deleted.
import Link from 'next/link';
import { useState } from 'react';
import { CalendarPlus, FolderHeart, Pencil, ScanLine, Trash2 } from 'lucide-react';
import { useT, type TKey } from '@/lib/i18n';
import { api, type SharedScan } from '@/lib/api';
import { Button, OutcomePill } from '@/components/ui';
import { Empty, FormError, Load, Title, fmtWhen, useAction, useApi } from '@/components/care';
import type { Outcome } from '@core/policy';

export default function Records() {
  const { t, lang } = useT();
  const q = useApi<SharedScan[]>('/scans');
  const { busy, error, run } = useAction();
  const [asking, setAsking] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; spot_name: string; note: string } | null>(null);

  async function saveEdit() {
    if (!editing) return;
    const { id, spot_name, note } = editing;
    if (await run(() => api(`/scans/${id}`, { method: 'PATCH', body: { spot_name: spot_name.trim(), note: note.trim() } }))) {
      setEditing(null);
      q.reload();
    }
  }

  async function remove(id: string) {
    if (await run(() => api(`/scans/${id}`, { method: 'DELETE' }))) {
      setAsking(null);
      q.reload();
    }
  }

  return (
    <>
      <Title sub={t('sk.records.sub')} action={<Button href="/app/scan" size="sm" icon={ScanLine}>{t('nav.scan')}</Button>}>{t('sk.records.title')}</Title>
      <FormError>{error}</FormError>
      <Load q={q}>
        {(rows) =>
          rows.length ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="records">
              {rows.map((s) => (
                <li key={s.id} className="overflow-hidden rounded-2xl border border-line bg-white shadow-card" data-testid="record">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.image_url} alt={s.spot_name || t('sk.view.photo')} className="aspect-[4/3] w-full bg-paper-light object-cover" loading="lazy" />
                  <div className="space-y-2 p-4">
                    <OutcomePill outcome={s.outcome as Outcome} label={t(`out.${s.outcome}` as TKey)} />
                    {editing?.id === s.id ? (
                      <div className="space-y-2" data-testid="record-form">
                        <label className="block text-[13px] font-semibold text-ink-soft">
                          {t('sk.edit.name')}
                          <input value={editing.spot_name} maxLength={80} onChange={(e) => setEditing({ ...editing, spot_name: e.target.value })} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-[15px] font-normal text-ink focus:border-brand focus:outline-none" data-testid="record-name" />
                        </label>
                        <label className="block text-[13px] font-semibold text-ink-soft">
                          {t('scan.details.note')}
                          <textarea value={editing.note} maxLength={500} rows={3} onChange={(e) => setEditing({ ...editing, note: e.target.value })} className="mt-1 w-full rounded-xl border border-line bg-white p-3 text-[15px] font-normal text-ink focus:border-brand focus:outline-none" data-testid="record-note" />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" disabled={busy} onClick={saveEdit} data-testid="record-save">{t('sk.edit.save')}</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="font-semibold text-ink">{s.spot_name || t('sk.view.photo')}</p>
                        <p className="text-[13px] text-ink-faint">{fmtWhen(s.created_at, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                        {s.note && <p className="line-clamp-2 text-[14px] text-ink-soft">{s.note}</p>}
                      </>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button href="/patient" size="sm" variant="secondary" icon={CalendarPlus}>{t('nav.find')}</Button>
                      {editing?.id !== s.id && (
                        <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing({ id: s.id, spot_name: s.spot_name ?? '', note: s.note ?? '' })} data-testid="record-edit">{t('sk.edit')}</Button>
                      )}
                      {asking === s.id ? (
                        <Button size="sm" variant="danger" icon={Trash2} disabled={busy} onClick={() => remove(s.id)} data-testid="record-delete-yes">{t('sk.delete.confirm')}</Button>
                      ) : (
                        <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setAsking(s.id)} aria-label={t('sk.delete')} data-testid="record-delete">{t('sk.delete')}</Button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={FolderHeart}>
              {t('sk.records.empty')}{' '}
              <Link href="/app/scan" className="font-semibold text-brand underline-offset-2 hover:underline">{t('nav.scan')}</Link>
            </Empty>
          )
        }
      </Load>
    </>
  );
}

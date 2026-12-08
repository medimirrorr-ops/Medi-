'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Check, ChevronRight, Paperclip, Phone, Pill, Plus, Send, Trash2, UserX, X } from 'lucide-react';
import type { Outcome } from '@core/policy';
import { useT, type TKey } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Appointment, type Prescription } from '@/lib/api';
import { Banner, Button, OutcomePill } from '@/components/ui';
import { Field, FormError, Input, Load, Panel, Status, Textarea, Title, fmtWhen, useAction, useApi } from '@/components/care';
import { ChatPanel, VideoPanel } from '@/components/VisitExtras';

type Row = { name: string; strength: string; form: string; dose: string; days: string; quantity: string; restricted: boolean };
const blank = (): Row => ({ name: '', strength: '', form: '', dose: '', days: '', quantity: '', restricted: false });

function RxWriter({ a, onSent }: { a: Appointment; onSent: (shops: number) => void }) {
  const { t } = useT();
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [note, setNote] = useState('');
  const [advice, setAdvice] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const { busy, error, run } = useAction();
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const items = rows.filter((r) => r.name.trim().length >= 2);

  async function send() {
    const fd = new FormData();
    fd.append('data', JSON.stringify({
      appointment_id: a.id, diagnosis_note: note, advice,
      items: items.map((r) => ({ ...r, name: r.name.trim(), days: Number(r.days) || 0 })),
    }));
    if (file) fd.append('file', file);
    const rx = await run(() => api<Prescription & { shops_reached?: number }>('/prescriptions', { form: fd }));
    if (rx) {
      onSent(rx.shops_reached ?? 0);
      setRows([blank()]);
      setNote('');
      setAdvice('');
      setFile(null);
    }
  }

  return (
    <Panel title={t('dr.write')}>
      <p className="-mt-1 mb-4 text-sm text-ink-soft">{t('dr.write.sub')}</p>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="rounded-xl border border-line bg-paper-light p-3" data-testid="rx-row">
            <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr]">
              <Input placeholder={t('dr.item.name')} aria-label={t('dr.item.name')} value={r.name} onChange={(e) => set(i, { name: e.target.value })} data-testid="rx-name" />
              <Input placeholder={t('dr.item.strength')} aria-label={t('dr.item.strength')} value={r.strength} onChange={(e) => set(i, { strength: e.target.value })} />
              <Input placeholder={t('dr.item.form')} aria-label={t('dr.item.form')} value={r.form} onChange={(e) => set(i, { form: e.target.value })} />
              <Input placeholder={t('dr.item.dose')} aria-label={t('dr.item.dose')} value={r.dose} onChange={(e) => set(i, { dose: e.target.value })} dir="ltr" />
              <Input placeholder={t('dr.item.days')} aria-label={t('dr.item.days')} type="number" min={0} value={r.days} onChange={(e) => set(i, { days: e.target.value })} dir="ltr" />
              <Input placeholder={t('dr.item.qty')} aria-label={t('dr.item.qty')} value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value })} />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={r.restricted} onChange={(e) => set(i, { restricted: e.target.checked })} className="h-4 w-4 accent-brand" />
                {t('dr.item.restricted')}
              </label>
              {rows.length > 1 && (
                <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="flex items-center gap-1 text-sm font-semibold text-urgent">
                  <Trash2 className="h-4 w-4" />{t('dr.item.remove')}
                </button>
              )}
            </div>
          </div>
        ))}
        {rows.length < 30 && <Button variant="secondary" size="sm" icon={Plus} onClick={() => setRows([...rows, blank()])}>{t('dr.item.add')}</Button>}
        <Field label={t('dr.note')}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} /></Field>
        <Field label={t('dr.advice')}><Textarea value={advice} onChange={(e) => setAdvice(e.target.value)} maxLength={2000} /></Field>
        <Field label={<span className="flex items-center gap-1.5"><Paperclip className="h-4 w-4" />{t('dr.file')} <span className="font-normal text-ink-faint">({t('c.optional')})</span></span>}>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:me-3 file:rounded-full file:border-0 file:bg-brand-tint file:px-4 file:py-2 file:font-semibold file:text-brand-deep" />
        </Field>
        <FormError>{error}</FormError>
        <Button size="lg" icon={Send} onClick={send} disabled={busy || !items.length} data-testid="rx-send">{t('dr.send')}</Button>
      </div>
    </Panel>
  );
}

export default function DoctorAppointment() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useT();
  const { me } = useAuth();
  const q = useApi<Appointment>(`/appointments/${id}`, 30000);
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState<number | null>(null);

  async function setStatus(status: string) {
    if (await run(() => api(`/appointments/${id}/status`, { body: { status } }))) q.reload();
  }

  return (
    <Load q={q}>
      {(a) => {
        const s = a.scan;
        const p = s ? Math.round((s.probabilities[s.top_class] ?? 0) * 100) : 0;
        return (
          <div className="space-y-4">
            <Title sub={`${fmtWhen(a.start_at, lang)} · ${t(a.mode === 'video' ? 'ap.mode.video' : 'ap.mode.in_person')}`} action={<Status status={a.status} />}>
              {a.patient_name}{a.patient_age != null && <span className="text-ink-soft"> · {t('ap.age', { age: a.patient_age })}</span>}
            </Title>

            <Panel title={t('dr.patient')} action={a.patient?.phone && <Button href={`tel:${a.patient.phone}`} size="sm" variant="secondary" icon={Phone}>{t('c.call')}</Button>}>
              {a.reason ? <p className="whitespace-pre-line text-[15px]">{a.reason}</p> : <p className="text-ink-faint">—</p>}
              {a.patient?.pincode && <p className="mt-2 text-sm text-ink-soft">{t('auth.pincode')}: {a.patient.pincode}</p>}
            </Panel>

            {s && (
              <Panel title={t('dr.scan')}>
                <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.image_url} alt={s.spot_name || t('dr.scan')} className="aspect-square w-full rounded-xl border border-line object-cover" data-testid="scan-img" />
                  <div className="space-y-3">
                    <OutcomePill outcome={s.outcome as Outcome} label={t(`out.${s.outcome}` as TKey)} />
                    {s.spot_name && <p className="font-semibold">{s.spot_name}</p>}
                    <p className="text-[15px]">{t('dr.scan.top', { cls: t(`cls.${s.top_class}` as TKey), p })}</p>
                    {s.note && <p className="text-sm text-ink-soft">{s.note}</p>}
                    <p className="text-xs text-ink-faint">{s.model_version} · {fmtWhen(s.created_at, lang)}</p>
                    <Banner tone="warn">{t('dr.scan.note')}</Banner>
                  </div>
                </div>
              </Panel>
            )}

            <VideoPanel a={a} />

            <FormError>{error}</FormError>
            {me?.verified && (
              <div className="flex flex-wrap gap-2">
                {a.status === 'requested' && (
                  <>
                    <Button icon={Check} onClick={() => setStatus('confirmed')} disabled={busy} data-testid="confirm-appt">{t('dr.confirm')}</Button>
                    <Button variant="ghost" icon={X} onClick={() => setStatus('cancelled')} disabled={busy}>{t('dr.decline')}</Button>
                  </>
                )}
                {a.status === 'confirmed' && (
                  <>
                    <Button variant="secondary" icon={Check} onClick={() => setStatus('completed')} disabled={busy}>{t('dr.complete')}</Button>
                    <Button variant="ghost" icon={UserX} onClick={() => setStatus('no_show')} disabled={busy}>{t('dr.no_show')}</Button>
                  </>
                )}
              </div>
            )}

            {sent !== null && <Banner>{sent ? t('dr.sent', { n: sent }) : t('dr.sent_noshops')}</Banner>}

            {!!a.prescriptions?.length && (
              <Panel title={t('ap.rx')}>
                <ul className="divide-y divide-line">
                  {a.prescriptions.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 py-2.5"><Pill className="h-5 w-5 text-brand" />{fmtWhen(r.created_at, lang)} · {t('or.medicines', { n: r.items })}</li>
                  ))}
                </ul>
              </Panel>
            )}

            {me?.verified && (a.status === 'confirmed' || a.status === 'completed') ? (
              <RxWriter a={a} onSent={(n) => (setSent(n), q.reload())} />
            ) : (
              a.status === 'requested' && <p className="text-sm text-ink-soft">{t('dr.need_confirm')}</p>
            )}
            <ChatPanel a={a} />
            <Link href="/doctor" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><ChevronRight className="h-4 w-4 rotate-180 rtl:rotate-0" />{t('c.back')}</Link>
          </div>
        );
      }}
    </Load>
  );
}

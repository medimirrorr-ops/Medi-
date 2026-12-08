'use client';

import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowRight, Camera, CheckCircle2, ChevronDown, Cloud, FileText, FolderHeart, Info, Layers, Pencil, ShieldAlert, Smartphone, Trash2 } from 'lucide-react';
import { db, deleteScan, openPhoto } from '@/lib/db';
import { api, type SharedScan } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, useT, type TKey } from '@/lib/i18n';
import { useLive } from '@/lib/hooks';
import { localePath } from '@/i18n/config';
import { camToDataUrl } from '@/lib/image';
import { Banner, Button, Card, OUTCOME_STYLE, usePhotoUrl } from '@/components/ui';

export default function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useT();
  const data = useLive(async () => {
    const scan = await db.scans.get(id);
    const spot = scan ? await db.spots.get(scan.spotId) : undefined;
    return { scan, spot };
  }, [id]);
  const photoUrl = usePhotoUrl(data?.scan);
  const { me } = useAuth();
  const [heat, setHeat] = useState(85); // how strongly the "where the AI looked" colours are drawn (compare slider)
  const [heatUrl, setHeatUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<'idle' | 'busy' | 'error'>('idle');
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null); // null: not editing
  const [noteSaved, setNoteSaved] = useState(false);
  const [asking, setAsking] = useState(false);

  async function saveNote() {
    const s = data?.scan;
    if (!s || note === null) return;
    const text = note.trim().slice(0, 500);
    await db.scans.update(s.id, { note: text });
    // The copy in the health record (if saved) gets the same note; if that fails the phone copy is still updated.
    if (s.savedId) await api(`/scans/${s.savedId}`, { method: 'PATCH', body: { note: text } }).catch(() => {});
    setNote(null);
    setNoteSaved(true);
  }

  async function remove() {
    const s = data?.scan;
    if (!s) return;
    await deleteScan(s.id);
    router.replace(`/app/spots/${s.spotId}`);
  }

  async function save() {
    const s = data?.scan;
    if (!s) return;
    setSaving('busy');
    try {
      const fd = new FormData();
      fd.append('file', await openPhoto(s), 'scan.jpg');
      fd.append('meta', JSON.stringify({
        outcome: s.outcome, top_class: s.topClass, probabilities: s.probabilities, model_version: s.modelVersion,
        spot_name: data?.spot?.name ?? '', note: s.note ?? '',
      }));
      const saved = await api<SharedScan>('/scans', { form: fd });
      await db.scans.update(s.id, { savedId: saved.id });
      setSaving('idle');
    } catch {
      setSaving('error');
    }
  }

  useEffect(() => {
    const s = data?.scan;
    if (s?.cam && s.camSize) setHeatUrl(camToDataUrl(s.cam, s.camSize));
  }, [data?.scan]);

  if (!data) return <div className="h-96 animate-pulse rounded-3xl bg-white/60" />;
  const { scan, spot } = data;
  if (!scan) return <Banner tone="warn">{t('out.notfound')}</Banner>;

  const st = OUTCOME_STYLE[scan.outcome];
  const Icon = st.icon;
  const steps = t(`out.next.${scan.outcome}` as TKey).split('|');
  const sorted = Object.entries(scan.probabilities).sort((a, b) => b[1] - a[1]);
  const showPattern = scan.outcome !== 'cant_tell';

  return (
    <div className="mx-auto max-w-4xl animate-fade-up">
      <div className="grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-8">
        {/* Photo, and where the AI looked (Grad-CAM) side by side */}
        <div className="space-y-3">
          {heatUrl ? (
            <>
              <div className="grid grid-cols-2 gap-2" data-testid="gradcam">
                <figure className="relative aspect-square overflow-hidden rounded-2xl bg-ink shadow-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {photoUrl && <img src={photoUrl} alt={t('sk.view.photo')} className="h-full w-full object-cover" />}
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-6 text-[13px] font-semibold text-white">{t('sk.view.photo')}</figcaption>
                </figure>
                <figure className="relative aspect-square overflow-hidden rounded-2xl bg-ink shadow-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {photoUrl && <img src={photoUrl} alt="" className="h-full w-full object-cover" />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={heatUrl} alt={t('sk.view.ai')} className="absolute inset-0 h-full w-full" style={{ opacity: heat / 100 }} data-testid="gradcam-overlay" />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-6 text-[13px] font-semibold text-white">{t('sk.view.ai')}</figcaption>
                </figure>
              </div>
              <label className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-[13px] font-semibold text-ink-soft shadow-sm">
                <span className="shrink-0">{t('sk.view.compare')}</span>
                <input type="range" min={0} max={100} value={heat} onChange={(e) => setHeat(Number(e.target.value))} className="w-full accent-brand" aria-label={t('sk.view.compare')} data-testid="gradcam-slider" />
              </label>
              <p className="text-[13px] leading-snug text-ink-soft">{t('sk.cam.explain')}</p>
            </>
          ) : (
            <div className="relative aspect-square overflow-hidden rounded-3xl bg-ink shadow-lift">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {photoUrl && <img src={photoUrl} alt={t('sk.view.photo')} className="h-full w-full object-cover" />}
            </div>
          )}
          {!heatUrl && scan.reason === 'quality' && (
            <p className="rounded-xl border border-unsure-line bg-unsure-bg p-3 text-[13px] font-medium text-unsure" data-testid="no-heatmap">{t('sk.cam.none.quality')}</p>
          )}
          <div className="flex items-center justify-between gap-2 px-1 text-[13px] text-ink-faint">
            <span className="font-semibold text-ink-soft">{spot?.name}</span>
            <span>{formatDate(scan.createdAt, lang, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
          </div>
          {scan.source && (
            <p className="flex items-start gap-2 px-1 text-[13px] text-ink-faint" data-testid="scan-source">
              {scan.source === 'server' ? <Cloud className="mt-px h-4 w-4 shrink-0" /> : <Smartphone className="mt-px h-4 w-4 shrink-0" />}
              {scan.source === 'server' ? t('sk.source.server') : t('sk.source.device')}
            </p>
          )}
        </div>

        {/* Outcome */}
        <div className="space-y-5">
          <div className={clsx('rounded-3xl border p-6', st.bg, st.line)}>
            <div className={clsx('flex items-center gap-3', st.text)}>
              <span className={clsx('flex h-11 w-11 items-center justify-center rounded-2xl text-white', st.solid)}>
                <Icon className="h-6 w-6" />
              </span>
              <h1 className="font-display text-[28px] leading-tight tracking-tight md:text-[32px]">{t(`out.${scan.outcome}`)}</h1>
            </div>
            <p className="mt-4 text-[15px] leading-relaxed text-ink">{t(`out.${scan.outcome}.body` as TKey)}</p>
            {showPattern && (
              <p className="mt-4 text-sm text-ink-soft">
                {t('out.closest')}: <span className="font-semibold text-ink">{t(`cls.${scan.topClass}` as TKey)}</span>
                {' · '}
                <a href={localePath(lang, `/conditions/${scan.topClass}`)} className="font-semibold text-brand underline-offset-2 hover:underline">
                  {t('out.learn')}
                </a>
              </p>
            )}
            {scan.escalated && (
              <p className="mt-3 flex items-start gap-2 text-sm font-medium text-urgent">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> {t('out.escalated')}
              </p>
            )}
            {scan.reason === 'quality' && !scan.escalated && <p className="mt-3 text-sm font-medium text-unsure">{t('out.quality')}</p>}
          </div>

          <Card className="p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-faint">{t('out.next')}</h2>
            <ol className="mt-3 space-y-3">
              {steps.map((s, i) => (
                <li key={s} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-paper text-[13px] font-bold text-ink-soft">{i + 1}</span>
                  <span className="text-[15px] leading-snug">{s}</span>
                </li>
              ))}
            </ol>
          </Card>

          {me?.role === 'patient' && (
            scan.savedId ? (
              <p className="flex items-center gap-2 rounded-2xl border border-low-line bg-low-bg p-4 text-[15px] font-semibold text-ink" data-testid="saved">
                <CheckCircle2 className="h-5 w-5 text-low" /> {t('sk.saved')}
              </p>
            ) : (
              <div>
                <Button full icon={FolderHeart} onClick={save} disabled={saving === 'busy'} data-testid="save-record">{t('sk.save')}</Button>
                {saving === 'error' && <p className="mt-2 text-[13px] font-semibold text-urgent" role="alert">{t('c.error')}</p>}
              </div>
            )
          )}

          <div className="grid grid-cols-2 gap-3">
            <Button href="/app/report" variant={scan.outcome === 'see_a_doctor_soon' ? 'primary' : 'secondary'} icon={FileText}>
              {t('out.report')}
            </Button>
            <Button href={`/app/scan?spot=${scan.spotId}`} variant="secondary" icon={Camera}>
              {t('out.again')}
            </Button>
          </div>
          <Button href={`/app/spots/${scan.spotId}`} variant="ghost" full icon={Layers}>
            {t('out.timeline')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
        </div>
      </div>

      {/* Note, and deleting this check from the phone */}
      <section className="mt-6 space-y-3 rounded-2xl border border-line bg-paper-card p-5 shadow-card" data-testid="scan-note">
        <h2 className="text-sm font-semibold">{t('scan.details.note')}</h2>
        {note === null ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-[15px] text-ink-soft">{scan.note || '—'}</p>
            <Button size="sm" variant="secondary" icon={Pencil} onClick={() => { setNote(scan.note ?? ''); setNoteSaved(false); }} data-testid="note-edit">{t('sk.edit')}</Button>
          </div>
        ) : (
          <div className="space-y-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={3}
              className="w-full rounded-xl border border-line bg-white p-3 text-[15px] focus:border-brand focus:outline-none"
              aria-label={t('scan.details.note')}
              data-testid="note-input"
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={saveNote} data-testid="note-save">{t('sk.edit.save')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setNote(null)}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}
        {noteSaved && <p className="text-[13px] font-semibold text-low" role="status">{t('sk.edit.saved')}</p>}
        <div className="border-t border-line pt-3">
          {asking ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="danger" icon={Trash2} onClick={remove} data-testid="scan-delete-yes">{t('sk.delete.confirm')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>{t('common.cancel')}</Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setAsking(true)} data-testid="scan-delete">{t('sk.delete')}</Button>
          )}
          {scan.savedId && <p className="mt-2 text-[13px] text-ink-faint">{t('sk.delete.phone')}</p>}
        </div>
      </section>

      {/* Details */}
      <Card className="mt-6 overflow-hidden">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between p-5 text-start">
          <span className="flex items-center gap-2 font-semibold">
            <Info className="h-4 w-4 text-ink-faint" /> {t('out.why')}
          </span>
          <ChevronDown className={clsx('h-5 w-5 text-ink-faint transition', open && 'rotate-180')} />
        </button>
        {open && (
          <div className="grid gap-6 border-t border-line p-5 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold">{t('out.probs')}</h3>
              <ul className="mt-3 space-y-2.5">
                {sorted.map(([cls, p]) => (
                  <li key={cls}>
                    <div className="flex justify-between text-[13px]">
                      <span>{t(`cls.${cls}` as TKey)}</span>
                      <span className="tabular-nums text-ink-soft">{Math.round(p * 100)}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper">
                      <div className="h-full rounded-full bg-ink-soft/70" style={{ width: `${Math.max(1, p * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[13px] leading-snug text-ink-faint">{t('out.probs.note')}</p>
            </div>
            <div className="space-y-3 text-[13px] text-ink-soft">
              <h3 className="text-sm font-semibold text-ink">{t('out.heatmap')}</h3>
              {!heatUrl && <p>{t('out.heatmap.hidden')}</p>}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-paper p-3">
                <dt>{t('scan.q.light')}</dt>
                <dd className="tabular-nums">{scan.quality.brightness}</dd>
                <dt>{t('scan.q.focus')}</dt>
                <dd className="tabular-nums">{scan.quality.focus}</dd>
                <dt>{t('report.model')}</dt>
                <dd className="truncate">{scan.modelVersion}</dd>
                <dt>ms</dt>
                <dd className="tabular-nums">{scan.inferenceMs}</dd>
              </dl>
            </div>
          </div>
        )}
      </Card>

      <p className="mt-6 text-center text-[13px] text-ink-faint">{t('out.disclaimer')}</p>
    </div>
  );
}

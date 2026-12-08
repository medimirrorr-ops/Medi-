'use client';

import clsx from 'clsx';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Cloud, Cpu, Plus, ShieldCheck } from 'lucide-react';
import { decide, gradcamFor } from '@core/policy';
import { db, sealPhoto, uid, type Scan, type Side, type Spot } from '@/lib/db';
import { canvasToBlob, resizeCanvas } from '@/lib/image';
import { runModel, loadModel } from '@/lib/model';
import { api } from '@/lib/api';
import { useT, type TKey } from '@/lib/i18n';
import { useSpots } from '@/lib/hooks';
import { BodyMap, regionAt } from '@/components/BodyMap';
import { Camera, type Capture } from '@/components/Camera';
import { Banner, Button, Card, OutcomePill, Photo, Toggle } from '@/components/ui';
import { useModel } from '@/components/ModelProvider';

type Step = 0 | 1 | 2;

/** Reply of POST /v1/predict (services/api/app/main.py). The server never stores the photo. */
interface PredictOut {
  outcome: Scan['outcome']; reason: string; escalated: boolean; top_class: string; top_probability: number; urgent_score: number;
  probabilities: Record<string, number>; gradcam: number[] | null; gradcam_size: number | null; model_version: string; smoke_model: boolean;
}

export default function ScanPage() {
  return (
    <Suspense>
      <ScanFlow />
    </Suspense>
  );
}

function Stepper({ step }: { step: Step }) {
  const { t } = useT();
  const labels: TKey[] = ['scan.step.where', 'scan.step.photo', 'scan.step.details'];
  return (
    <ol className="mb-6 flex items-center gap-2 md:mb-8">
      {labels.map((l, i) => (
        <li key={l} className="flex flex-1 items-center gap-2">
          <span
            className={clsx(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold transition',
              i < step ? 'bg-brand text-white' : i === step ? 'bg-ink text-white' : 'bg-line text-ink-faint',
            )}
          >
            {i < step ? <Check className="h-4 w-4" /> : i + 1}
          </span>
          <span className={clsx('text-sm font-semibold', i === step ? 'text-ink' : 'text-ink-faint', 'hidden sm:inline')}>{t(l)}</span>
          {i < 2 && <span className={clsx('h-0.5 flex-1 rounded', i < step ? 'bg-brand' : 'bg-line')} />}
        </li>
      ))}
    </ol>
  );
}

function ScanFlow() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const model = useModel();
  const spots = useSpots();

  const [step, setStep] = useState<Step>(0);
  const [side, setSide] = useState<Side>('front');
  const [spotId, setSpotId] = useState<string | null>(params.get('spot'));
  const [draft, setDraft] = useState<{ x: number; y: number; region: string } | null>(null);
  const [name, setName] = useState('');
  const [capture, setCapture] = useState<Capture | null>(null);
  const [bleeding, setBleeding] = useState(false);
  const [itching, setItching] = useState(false);
  const [changed, setChanged] = useState(false);
  const [sizeMm, setSizeMm] = useState('');
  const [note, setNote] = useState('');
  const [cloud, setCloud] = useState(false); // consent for this one photo to be checked on the server
  const [busy, setBusy] = useState<0 | 1 | 2 | 3>(0);
  const [error, setError] = useState<string | null>(null);

  const existing = useMemo(() => spots?.find((s) => s.id === spotId) ?? null, [spots, spotId]);
  useEffect(() => {
    if (existing) setSide(existing.side);
  }, [existing]);

  const canNext0 = !!existing || (!!draft && name.trim().length > 0);

  function pick(x: number, y: number) {
    const region = regionAt(side, x, y);
    setSpotId(null);
    setDraft({ x, y, region });
    setName(t(`region.${region}` as TKey));
  }

  async function analyze() {
    if (!capture) return;
    setError(null);
    setBusy(1);
    const t0 = Date.now();
    try {
      let spot: Spot | null = existing;
      const prevScans = existing ? await db.scans.where('spotId').equals(existing.id).sortBy('createdAt') : [];
      const firstMeasured = prevScans.find((s) => s.sizeMm != null)?.sizeMm ?? null;
      const mm = sizeMm.trim() ? Number(sizeMm) : null;
      const growthMm = mm != null && firstMeasured != null ? mm - firstMeasured : undefined;
      const blob = await canvasToBlob(capture.canvas);

      // 1. With consent for this photo: the MediMirror AI on the server (newest model). 2. Otherwise, or with no
      // internet: the model on this phone. Both apply the same safety rules (packages/core and app/policy.py).
      let server: PredictOut | null = null;
      if (cloud) {
        setBusy(2);
        const fd = new FormData();
        fd.append('file', blob, 'scan.jpg');
        fd.append('consent', 'true');
        fd.append('bleeding', String(bleeding));
        fd.append('changed', String(changed));
        if (growthMm != null) fd.append('growth_mm', String(growthMm));
        server = await api<PredictOut>('/predict', { form: fd }).catch(() => null);
      }
      let r: Pick<Scan, 'outcome' | 'reason' | 'topClass' | 'topProbability' | 'urgentScore' | 'escalated' | 'probabilities' | 'logits' | 'cam' | 'camSize' | 'modelVersion' | 'smokeModel' | 'inferenceMs' | 'source'>;
      if (server) {
        r = {
          outcome: server.outcome, reason: server.reason, topClass: server.top_class, topProbability: server.top_probability,
          urgentScore: server.urgent_score, escalated: server.escalated, probabilities: server.probabilities, logits: [],
          cam: server.gradcam, camSize: server.gradcam_size ?? 0, modelVersion: server.model_version, smokeModel: server.smoke_model,
          inferenceMs: Date.now() - t0, source: 'server',
        };
      } else {
        const meta = await loadModel();
        setBusy(2);
        const size = meta.input.shape[2];
        const run = await runModel(resizeCanvas(capture.canvas, size).data, size);
        const res = decide(run.logits, meta, { qualityPassed: capture.quality.passed, escalation: { bleeding, changed, growthMm } });
        const topIdx = meta.classes.findIndex((c) => c.id === res.topClass);
        const cam = run.cam && run.camDims ? gradcamFor(run.cam, run.camDims, topIdx, meta) : null;
        r = {
          outcome: res.outcome, reason: res.reason, topClass: res.topClass, topProbability: res.topProbability, urgentScore: res.urgentScore,
          escalated: res.escalated, probabilities: res.probabilities, logits: run.logits, cam: cam ? Array.from(cam) : null,
          camSize: run.camDims ? run.camDims[2] : 0, modelVersion: `${meta.name} ${meta.version}`, smokeModel: !!meta.smoke_test_only,
          inferenceMs: run.ms, source: 'device',
        };
      }
      setBusy(3);

      if (!spot) {
        spot = { id: uid('spot'), name: name.trim(), region: draft!.region, side, x: draft!.x, y: draft!.y, createdAt: Date.now() };
        await db.spots.add(spot);
      }
      const scanId = uid('scan');
      await db.scans.add({
        id: scanId,
        spotId: spot.id,
        createdAt: Date.now(),
        ...(await sealPhoto(blob)),
        quality: capture.quality,
        ...r,
        symptoms: { bleeding, itching, changed },
        sizeMm: mm != null && Number.isFinite(mm) && mm > 0 ? mm : null,
        note: note.trim(),
      });
      // Let the progress animation finish so the steps are readable; inference itself is not delayed.
      await new Promise((r) => setTimeout(r, Math.max(0, 1400 - (Date.now() - t0))));
      router.push(`/app/result/${scanId}`);
    } catch (e) {
      setBusy(0);
      setError((e as Error).message);
    }
  }

  if (busy) return <Analyzing step={busy} photo={capture?.dataUrl} />;

  const modelBlocked = model.status === 'error';

  return (
    <div className="mx-auto max-w-2xl animate-fade-up">
      <Stepper step={step} />

      {step === 0 && (
        <section>
          <h1 className="font-display text-[28px] leading-tight tracking-tight md:text-4xl">{t('scan.where.title')}</h1>
          <p className="mt-1.5 text-ink-soft">{t('scan.where.sub')}</p>

          {spots && spots.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-ink-faint">{t('scan.where.existing')}</p>
              <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
                {spots.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSpotId(s.id);
                      setDraft(null);
                    }}
                    className={clsx(
                      'flex w-36 shrink-0 flex-col overflow-hidden rounded-2xl border-2 bg-white text-start transition',
                      spotId === s.id ? 'border-brand shadow-lift' : 'border-line hover:border-line-strong',
                    )}
                  >
                    <Photo scan={s.latest} className="aspect-[4/3] w-full" />
                    <span className="truncate px-3 pb-2.5 pt-2 text-sm font-semibold">{s.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <Card className="mt-6 p-4 md:p-6">
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Plus className="h-4 w-4" /> {t('scan.where.new')}
              </p>
              <div className="flex rounded-full border border-line bg-paper p-1 text-sm font-semibold">
                {(['front', 'back'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSide(s)}
                    className={clsx('rounded-full px-4 py-1.5 transition', side === s ? 'bg-white text-ink shadow-sm' : 'text-ink-soft')}
                  >
                    {t(s === 'front' ? 'scan.where.front' : 'scan.where.back')}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-row items-center gap-4 sm:gap-6">
              <div className="h-[290px] w-[132px] shrink-0 sm:h-[340px] sm:w-[160px]">
                <BodyMap
                  side={side}
                  label={t('scan.where.title')}
                  onPick={pick}
                  dots={[
                    ...(spots ?? []).filter((s) => s.side === side).map((s) => ({ id: s.id, x: s.x, y: s.y, outcome: s.outcome, active: s.id === spotId, label: s.name })),
                    ...(draft && !spotId ? [{ id: 'draft', x: draft.x, y: draft.y, active: true }] : []),
                  ]}
                  onDot={(id) => {
                    if (id !== 'draft') {
                      setSpotId(id);
                      setDraft(null);
                    }
                  }}
                />
              </div>
              <div className="w-full flex-1 self-center">
                {draft && !spotId ? (
                  <label className="block">
                    <span className="text-sm font-semibold text-ink-soft">{t('scan.where.name')}</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={40}
                      className="mt-1.5 h-12 w-full rounded-xl border border-line-strong bg-white px-4 text-[15px] outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
                    />
                  </label>
                ) : existing ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-brand-tint p-4">
                    <Check className="h-5 w-5 text-brand" />
                    <div>
                      <p className="font-semibold">{existing.name}</p>
                      {existing.outcome && <OutcomePill outcome={existing.outcome} label={t(`out.${existing.outcome}`)} className="mt-1" />}
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-sm text-ink-faint sm:text-start">{t('scan.where.sub')}</p>
                )}
              </div>
            </div>
          </Card>
        </section>
      )}

      {step === 1 && (
        <section>
          <h1 className="mb-5 font-display text-[28px] leading-tight tracking-tight md:text-4xl">{t('scan.photo.title')}</h1>
          <Camera value={capture} onChange={setCapture} />
        </section>
      )}

      {step === 2 && (
        <section>
          <h1 className="font-display text-[28px] leading-tight tracking-tight md:text-4xl">{t('scan.details.title')}</h1>
          <p className="mt-1.5 text-ink-soft">{t('scan.details.sub')}</p>
          <Card className="mt-6 divide-y divide-line px-4 md:px-6">
            <Toggle label={t('scan.details.bleeding')} value={bleeding} onChange={setBleeding} yes={t('yes')} no={t('no')} />
            <Toggle label={t('scan.details.changed')} value={changed} onChange={setChanged} yes={t('yes')} no={t('no')} />
            <Toggle label={t('scan.details.itching')} value={itching} onChange={setItching} yes={t('yes')} no={t('no')} />
            <label className="block py-4">
              <span className="text-[15px] text-ink">{t('scan.details.size')}</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.5}
                value={sizeMm}
                onChange={(e) => setSizeMm(e.target.value)}
                className="mt-2 h-12 w-40 rounded-xl border border-line-strong bg-white px-4 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
              />
              <span className="mt-1.5 block text-[13px] text-ink-faint">{t('scan.details.size.help')}</span>
            </label>
            <label className="block py-4">
              <span className="text-[15px] text-ink">{t('scan.details.note')}</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                maxLength={300}
                className="mt-2 w-full rounded-xl border border-line-strong bg-white px-4 py-3 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
              />
            </label>
          </Card>
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-white p-4 text-[15px] leading-snug text-ink" data-testid="cloud-consent-box">
            <input type="checkbox" checked={cloud} onChange={(e) => setCloud(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" data-testid="cloud-consent" />
            <span>
              <span className="flex items-center gap-1.5 font-semibold"><Cloud className="h-4 w-4 text-brand" /> {t('sk.consent')}</span>
              <span className="mt-1 block text-[13px] text-ink-soft">{t('sk.consent.off')}</span>
            </span>
          </label>
          {error && (
            <div className="mt-4">
              <Banner tone="danger">{t('model.model_error')} ({error})</Banner>
            </div>
          )}
        </section>
      )}

      <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 -mx-4 mt-8 flex items-center justify-between gap-3 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        {step > 0 ? (
          <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep((s) => (s - 1) as Step)}>
            {t('scan.back')}
          </Button>
        ) : (
          <span />
        )}
        {step < 2 ? (
          <Button onClick={() => setStep((s) => (s + 1) as Step)} disabled={step === 0 ? !canNext0 : !capture} size="lg">
            {t('scan.next')} <ArrowRight className="h-[18px] w-[18px] rtl:-scale-x-100" />
          </Button>
        ) : (
          <Button onClick={analyze} size="lg" icon={cloud ? Cloud : Cpu} disabled={!cloud && (modelBlocked || model.status === 'loading')} data-testid="analyze">
            {!cloud && model.status === 'loading' ? t('model.loading') : t('scan.analyze')}
          </Button>
        )}
      </div>
    </div>
  );
}

function Analyzing({ step, photo }: { step: 1 | 2 | 3; photo?: string }) {
  const { t } = useT();
  const items: TKey[] = ['an.1', 'an.2', 'an.3'];
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center text-center animate-fade-up" aria-live="polite">
      <div className="relative h-56 w-56 overflow-hidden rounded-[36px] bg-ink shadow-lift">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <img src={photo} alt="" className="h-full w-full object-cover opacity-90" />}
        <div className="absolute inset-0 bg-gradient-to-b from-brand/10 via-transparent to-brand/30" />
        <span className="absolute inset-x-0 top-1/2 h-16 animate-scan bg-gradient-to-b from-transparent via-sun/50 to-transparent" />
      </div>
      <h1 className="mt-8 font-display text-3xl tracking-tight">{t('an.title')}</h1>
      <ul className="mt-6 space-y-3 text-start">
        {items.map((k, i) => {
          const done = step > i + 1;
          const active = step === i + 1;
          return (
            <li key={k} className={clsx('flex items-center gap-3 text-[15px] transition', done || active ? 'text-ink' : 'text-ink-faint')}>
              <span
                className={clsx(
                  'flex h-6 w-6 items-center justify-center rounded-full',
                  done ? 'bg-brand text-white' : active ? 'border-2 border-brand border-t-transparent animate-spin' : 'border-2 border-line',
                )}
              >
                {done && <Check className="h-3.5 w-3.5" />}
              </span>
              {t(k)}
            </li>
          );
        })}
      </ul>
      <p className="mt-8 flex items-center gap-2 text-sm text-ink-soft">
        <ShieldCheck className="h-4 w-4 text-brand" /> {t('an.private')}
      </p>
    </div>
  );
}

'use client';

import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera as CameraIcon, CameraOff, CheckCircle2, ImageUp, Lock, RotateCcw, Sun, Focus, Sparkle, XCircle, AlertTriangle } from 'lucide-react';
import type { Quality } from '@/lib/db';
import { assessQuality, fileToCanvas, resizeCanvas, squareCrop } from '@/lib/image';
import { useT } from '@/lib/i18n';
import { Banner, Button } from './ui';
import { Cropper, loadPhoto } from './Cropper';

export interface Capture {
  canvas: HTMLCanvasElement; // 512 x 512 square
  dataUrl: string;
  quality: Quality;
}

function QualityChips({ q, compact }: { q: Quality | null; compact?: boolean }) {
  const { t } = useT();
  const items = [
    { ok: q?.lightingOk, label: t('scan.q.light'), icon: Sun },
    { ok: q?.focusOk, label: t('scan.q.focus'), icon: Focus },
    { ok: q?.glareOk, label: t('scan.q.glare'), icon: Sparkle },
  ];
  return (
    <div className="flex gap-2">
      {items.map(({ ok, label, icon: Icon }) => (
        <span
          key={label}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold backdrop-blur transition-colors',
            q == null ? 'bg-white/70 text-ink-soft' : ok ? 'bg-low-bg/95 text-low' : 'bg-monitor-bg/95 text-monitor',
            compact && 'px-2.5',
          )}
        >
          {q == null ? <Icon className="h-3.5 w-3.5" /> : ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
          {label}
        </span>
      ))}
    </div>
  );
}

export function Camera({ value, onChange }: { value: Capture | null; onChange: (c: Capture | null) => void }) {
  const { t } = useT();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const shootRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState<Quality | null>(null);
  const [raw, setRaw] = useState<HTMLCanvasElement | null>(null); // a taken or uploaded photo, waiting to be framed
  // asking: waiting for the browser's permission prompt; blocked: permission refused; none: no camera;
  // insecure: live camera needs https (e.g. a phone opening http://192.168.x.x); error: anything else.
  const [camState, setCamState] = useState<'idle' | 'asking' | 'on' | 'blocked' | 'none' | 'insecure' | 'error'>('idle');

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    if (!window.isSecureContext) return setCamState('insecure');
    if (!navigator.mediaDevices?.getUserMedia) return setCamState('none');
    setCamState('asking');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamState('on');
    } catch (e) {
      const n = (e as DOMException)?.name;
      setCamState(n === 'NotAllowedError' || n === 'SecurityError' ? 'blocked' : n === 'NotFoundError' || n === 'OverconstrainedError' || n === 'NotReadableError' ? 'none' : 'error');
    }
  }, []);

  useEffect(() => {
    if (!value && !raw) start(); // the camera is off while a photo is being framed
    return stop;
  }, [value, raw, start, stop]);

  // Live quality meter while the camera is on
  useEffect(() => {
    if (camState !== 'on' || value) return;
    const id = setInterval(() => {
      const v = videoRef.current;
      if (v && v.videoWidth) setLive(assessQuality(resizeCanvas(squareCrop(v, 256, 1.6), 256)));
    }, 500);
    return () => clearInterval(id);
  }, [camState, value]);

  function finish(canvas: HTMLCanvasElement) {
    const quality = assessQuality(resizeCanvas(canvas, 256));
    stop();
    setCamState('idle');
    onChange({ canvas, dataUrl: canvas.toDataURL('image/jpeg', 0.9), quality });
  }

  function capture() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    finish(squareCrop(v, 512, 1.6)); // same 1.6x zoom as the on-screen guide
  }

  async function upload(file?: File) {
    if (!file) return;
    stop();
    try {
      setRaw(await loadPhoto(file)); // the person frames the spot next
    } catch {
      finish(await fileToCanvas(file, 512)); // browsers without createImageBitmap options
    }
  }

  if (raw && !value)
    return (
      <Cropper
        src={raw}
        onDone={(c) => {
          setRaw(null);
          finish(c);
        }}
        onCancel={() => setRaw(null)}
      />
    );

  if (value) {
    const q = value.quality;
    return (
      <div className="space-y-4">
        <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-3xl bg-ink shadow-lift">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value.dataUrl} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-x-0 top-0 flex justify-center p-3">
            <QualityChips q={q} />
          </div>
        </div>
        {q.passed ? (
          <Banner icon={CheckCircle2}>{t('scan.q.ok')}</Banner>
        ) : (
          <Banner tone="warn" icon={AlertTriangle}>
            <p className="font-semibold">{t('scan.q.bad')}</p>
            <p className="mt-0.5 font-normal">{t('scan.q.bad.sub')}</p>
          </Banner>
        )}
        <div className="flex justify-center">
          <Button variant="secondary" icon={RotateCcw} onClick={() => onChange(null)}>
            {t('scan.photo.retake')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-3xl bg-ink shadow-lift">
        <video ref={videoRef} playsInline muted className={clsx('h-full w-full scale-[1.6] object-cover', camState !== 'on' && 'opacity-0')} />
        {camState === 'on' && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-[14%]">
              <div className="relative h-[56%] w-[56%] rounded-[28px] shadow-[0_0_0_9999px_rgba(0,0,0,.35)]">
                {['left-0 top-0 border-l-4 border-t-4 rounded-tl-[28px]', 'right-0 top-0 border-r-4 border-t-4 rounded-tr-[28px]', 'left-0 bottom-0 border-l-4 border-b-4 rounded-bl-[28px]', 'right-0 bottom-0 border-r-4 border-b-4 rounded-br-[28px]'].map((c) => (
                  <span key={c} className={clsx('absolute h-10 w-10 border-white', c)} />
                ))}
                <span className="absolute inset-x-6 top-1/2 h-px animate-scan bg-gradient-to-r from-transparent via-sun to-transparent" />
              </div>
            </div>
            <div className="absolute inset-x-0 top-0 flex justify-center p-3">
              <QualityChips q={live} compact />
            </div>
            <div className="absolute inset-x-0 bottom-0 flex justify-center pb-5">
              <button
                onClick={capture}
                aria-label={t('scan.photo.capture')}
                className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-white/25 ring-4 ring-white backdrop-blur transition active:scale-95"
              >
                <span className="h-14 w-14 rounded-full bg-white" />
              </button>
            </div>
          </>
        )}
        {camState !== 'on' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center text-white" data-testid="cam-state" data-state={camState}>
            {camState === 'idle' || camState === 'asking' ? (
              <>
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
                {camState === 'asking' && <p className="max-w-xs text-sm text-white/80">{t('sk.cam.asking')}</p>}
              </>
            ) : (
              <>
                {camState === 'blocked' || camState === 'insecure' ? <Lock className="h-10 w-10 opacity-70" /> : <CameraOff className="h-10 w-10 opacity-70" />}
                <p className="max-w-xs text-sm leading-relaxed text-white/85">
                  {camState === 'blocked' ? t('sk.cam.blocked') : camState === 'insecure' ? t('sk.cam.https') : camState === 'none' ? t('sk.cam.none') : t('scan.photo.nocam')}
                </p>
                {camState !== 'insecure' && (
                  <Button variant="secondary" size="sm" onClick={start} data-testid="cam-retry">
                    {t('sk.cam.retry')}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <p className="text-center text-sm text-ink-soft">{t('scan.photo.tips')}</p>
      <p className="text-center text-[13px] text-ink-faint">{t('sk.tip')}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {/* The phone's own camera app: works everywhere, also without https or camera permission for the browser. */}
        <input ref={shootRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid="take-photo" />
        <Button variant={camState === 'on' ? 'secondary' : 'primary'} icon={CameraIcon} onClick={() => shootRef.current?.click()}>
          {t('sk.take')}
        </Button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid="upload" />
        <Button variant="secondary" icon={ImageUp} onClick={() => fileRef.current?.click()}>
          {t('sk.gallery')}
        </Button>
      </div>
    </div>
  );
}

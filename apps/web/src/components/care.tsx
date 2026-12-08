'use client';

// Building blocks shared by the four portals.
import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { CheckCircle2, Inbox, LocateFixed, MapPin, RefreshCw, WifiOff } from 'lucide-react';
import { localeInfo } from '@/i18n/config';
import { useT, type Lang, type TKey } from '@/lib/i18n';
import { api, ApiError } from '@/lib/api';
import { Banner, Button, Spinner } from './ui';

// ── data ──────────────────────────────────────────────────────────────────
/** GET with loading/error state; `poll` refreshes every N ms while the tab is visible. */
export function useApi<T>(path: string | null, poll = 0) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const ctrl = useRef<AbortController | null>(null);

  const load = useCallback(
    async (quiet = false) => {
      if (!path) return;
      ctrl.current?.abort();
      const c = (ctrl.current = new AbortController());
      if (!quiet) setLoading(true);
      try {
        const d = await api<T>(path, { signal: c.signal });
        setData(d);
        setError(null);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError(e instanceof ApiError ? e : new ApiError(0, 'offline'));
      } finally {
        if (!c.signal.aborted) setLoading(false);
      }
    },
    [path],
  );

  useEffect(() => {
    load();
    if (!poll) return () => ctrl.current?.abort();
    const id = setInterval(() => document.visibilityState === 'visible' && load(true), poll);
    return () => {
      clearInterval(id);
      ctrl.current?.abort();
    };
  }, [load, poll]);

  return { data, error, loading, reload: () => load(true), setData };
}

/** Run a mutation with busy/error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useT();
  const run = useCallback(
    async <R,>(fn: () => Promise<R>, messages: Partial<Record<number, TKey>> = {}): Promise<R | undefined> => {
      setBusy(true);
      setError(null);
      try {
        return await fn();
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(0, 'offline');
        const key = messages[err.status];
        setError(key ? t(key) : err.status === 0 ? t('c.offline') : err.status >= 500 ? t('c.error') : err.detail || t('c.error'));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [t],
  );
  return { busy, error, setError, run };
}

// ── formatting ────────────────────────────────────────────────────────────
const IST = 'Asia/Kolkata';
export function fmtWhen(iso: string | null | undefined, lang: Lang, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(localeInfo(lang).intl, { timeZone: IST, ...opts }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}
export const fmtTime = (iso: string, lang: Lang) => fmtWhen(iso, lang, { hour: 'numeric', minute: '2-digit' });
export const fmtDay = (iso: string, lang: Lang) => fmtWhen(iso, lang, { weekday: 'short', day: 'numeric', month: 'short' });

/** Today's date in India as YYYY-MM-DD, plus n days. */
export function istDate(plusDays = 0) {
  const d = new Date(Date.now() + 5.5 * 3600_000 + plusDays * 86400_000);
  return d.toISOString().slice(0, 10);
}

// ── layout ────────────────────────────────────────────────────────────────
export function Title({ children, sub, action }: { children: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-tight text-ink md:text-[34px]">{children}</h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[15px] text-ink-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Panel({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={clsx('rounded-2xl border border-line bg-white p-4 shadow-card md:p-5', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-[17px] font-semibold text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Tabs<K extends string>({ value, onChange, items }: { value: K; onChange: (k: K) => void; items: { key: K; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto rounded-full border border-line bg-paper-light p-1">
      {items.map((it) => (
        <button
          key={it.key}
          role="tab"
          aria-selected={value === it.key}
          onClick={() => onChange(it.key)}
          className={clsx(
            'flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition',
            value === it.key ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink',
          )}
        >
          {it.label}
          {!!it.count && (
            <span className={clsx('min-w-5 rounded-full px-1.5 text-xs', value === it.key ? 'bg-white/20' : 'bg-brand text-white')}>{it.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

const TONES: Record<string, string> = {
  requested: 'bg-monitor-bg text-monitor border-monitor-line',
  pending: 'bg-monitor-bg text-monitor border-monitor-line',
  placed: 'bg-monitor-bg text-monitor border-monitor-line',
  confirmed: 'bg-brand-tint text-brand-deep border-brand-soft',
  responded: 'bg-brand-tint text-brand-deep border-brand-soft',
  ready: 'bg-brand-tint text-brand-deep border-brand-soft',
  out_for_delivery: 'bg-brand-tint text-brand-deep border-brand-soft',
  chosen: 'bg-low-bg text-low border-low-line',
  completed: 'bg-low-bg text-low border-low-line',
  cancelled: 'bg-unsure-bg text-unsure border-unsure-line',
  declined: 'bg-unsure-bg text-unsure border-unsure-line',
  closed: 'bg-unsure-bg text-unsure border-unsure-line',
  no_show: 'bg-urgent-bg text-urgent border-urgent-line',
};
export function Status({ status }: { status: string }) {
  const { t } = useT();
  return (
    <span className={clsx('inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold', TONES[status] ?? TONES.closed)}>
      {t(`st.${status}` as TKey)}
    </span>
  );
}

export function Empty({ children, icon: Icon = Inbox }: { children: ReactNode; icon?: typeof Inbox }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-paper-light px-6 py-10 text-center text-[15px] text-ink-soft">
      <Icon className="h-8 w-8 text-ink-faint" strokeWidth={1.6} />
      <p className="max-w-sm">{children}</p>
    </div>
  );
}

export function Loading() {
  const { t } = useT();
  return (
    <div className="space-y-3" aria-busy="true" aria-label={t('c.loading')}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 animate-pulse2 rounded-2xl bg-line/60" />
      ))}
    </div>
  );
}

export function LoadError({ error, retry }: { error: ApiError; retry: () => void }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-start gap-3">
      <Banner tone="warn" icon={error.status === 0 ? WifiOff : undefined}>
        {error.status === 0 ? t('c.offline') : error.status === 404 ? t('c.none') : t('c.error')}
      </Banner>
      <Button variant="secondary" size="sm" icon={RefreshCw} onClick={retry}>
        {t('c.retry')}
      </Button>
    </div>
  );
}

/** Render loading / error / data for a useApi result. */
export function Load<T>({ q, children }: { q: { data?: T; error: ApiError | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <LoadError error={q.error} retry={q.reload} />;
  return <Loading />;
}

// ── forms ─────────────────────────────────────────────────────────────────
const inputCls =
  'w-full rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-faint transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-paper';

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="mb-1.5 block text-sm font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}
    </label>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={clsx(inputCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={clsx(inputCls, 'resize-y', p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={clsx(inputCls, 'appearance-auto pe-8', p.className)} />;

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <Banner tone="danger">{children}</Banner>;
}

export function Choice<K extends string>({ value, onChange, options, name }: { value: K; onChange: (k: K) => void; options: { key: K; label: string; sub?: string; icon?: typeof Inbox }[]; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="grid gap-2 sm:grid-cols-2">
      {options.map(({ key, label, sub, icon: Icon }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          data-testid={`${name}-${key}`}
          className={clsx(
            'flex items-start gap-3 rounded-xl border p-3.5 text-start transition',
            value === key ? 'border-brand bg-brand-tint/60 ring-2 ring-brand/20' : 'border-line-strong bg-white hover:border-ink-faint',
          )}
        >
          {Icon && <Icon className={clsx('mt-0.5 h-5 w-5 shrink-0', value === key ? 'text-brand' : 'text-ink-faint')} />}
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold text-ink">{label}</span>
            {sub && <span className="mt-0.5 block text-[13px] leading-snug text-ink-soft">{sub}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Location from the phone's GPS (asked only on tap) + PIN code. */
export function LocationField({
  value,
  onChange,
  required,
}: {
  value: { lat: number | null; lng: number | null; pincode: string; address?: string };
  onChange: (v: { lat: number | null; lng: number | null; pincode: string; address?: string }) => void;
  required?: boolean;
}) {
  const { t } = useT();
  const [state, setState] = useState<'idle' | 'busy' | 'denied'>('idle');
  const has = value.lat != null && value.lng != null;
  const locate = () => {
    if (!navigator.geolocation) return setState('denied');
    setState('busy');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onChange({ ...value, lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) });
        setState('idle');
      },
      () => setState('denied'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };
  return (
    <fieldset className="space-y-3 rounded-xl border border-line bg-paper-light p-3.5">
      <legend className="px-1 text-sm font-semibold text-ink">
        {t('auth.location')} {!required && <span className="font-normal text-ink-faint">({t('c.optional')})</span>}
      </legend>
      <p className="text-[13px] text-ink-soft">{t('auth.location.why')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant={has ? 'secondary' : 'primary'} size="sm" icon={has ? CheckCircle2 : LocateFixed} onClick={locate} disabled={state === 'busy'} data-testid="locate">
          {state === 'busy' ? <Spinner className="h-4 w-4" /> : null}
          {has ? t('auth.location.got') : t('auth.location.use')}
        </Button>
        {has && (
          <span className="flex items-center gap-1 text-xs text-ink-faint" dir="ltr">
            <MapPin className="h-3.5 w-3.5" /> {value.lat?.toFixed(3)}, {value.lng?.toFixed(3)}
          </span>
        )}
      </div>
      {state === 'denied' && <p className="text-[13px] font-medium text-urgent">{t('auth.location.denied')}</p>}
      <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
        <Field label={t('auth.pincode')}>
          <Input inputMode="numeric" pattern="\d{6}" maxLength={6} value={value.pincode} onChange={(e) => onChange({ ...value, pincode: e.target.value.replace(/\D/g, '') })} dir="ltr" data-testid="pincode" />
        </Field>
        {value.address !== undefined && (
          <Field label={t('auth.address')}>
            <Input value={value.address} maxLength={300} onChange={(e) => onChange({ ...value, address: e.target.value })} data-testid="address" />
          </Field>
        )}
      </div>
    </fieldset>
  );
}

export function Money({ n }: { n: number | null | undefined }) {
  const { t } = useT();
  return <>{n == null ? '—' : n === 0 ? t('c.free') : t('c.rs', { n })}</>;
}

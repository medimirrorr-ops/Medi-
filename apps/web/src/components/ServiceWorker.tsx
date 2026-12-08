'use client';

// Website → app. Registers the service worker (public/sw.js) and shows, at the bottom of the screen:
// - the install pop-up: only after the person has looked around (a second page or 30 seconds), never when the
//   app is already installed, and not again for 3 days after "Not now". Android/Chrome/Edge use the browser's
//   own install prompt; on the home page it comes after 3 seconds; iPhone/iPad get the "Share → Add to Home Screen" steps;
// - "A new version is ready – Update" when a new service worker is waiting;
// - a small notice while the phone is offline.
// There is no install button in the header.
import { LANGS } from '@/i18n/config';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { useInstall } from '@/lib/install';
import { useT } from '@/lib/i18n';

export type PwaLabels = { title: string; body: string; install: string; later: string; ios: string; update: string; updateBtn: string; offline: string };

// v2: "Not now" pressed under the old 14-day rule no longer hides the offer
const SNOOZE_KEY = 'mm-install-snooze-v2';
const SNOOZE_MS = 3 * 24 * 3600_000;
const ENGAGED_MS = 30_000;
const HOME_MS = 3_000; // on the home page the offer comes almost at once
const UPDATING = 'mm-sw-updating';

function snoozed() {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

/** Counts pages seen in this visit; "engaged" after the second page or 30 seconds. */
function useEngaged() {
  const path = usePathname();
  const [engaged, setEngaged] = useState(false);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    try {
      const prev = JSON.parse(sessionStorage.getItem('mm-pages') || '[]') as string[];
      prev.forEach((p) => seen.current.add(p));
    } catch {}
    seen.current.add(path);
    try {
      sessionStorage.setItem('mm-pages', JSON.stringify([...seen.current].slice(-20)));
    } catch {}
    if (seen.current.size >= 2) setEngaged(true);
  }, [path]);
  useEffect(() => {
    const seg = window.location.pathname.replace(/^\/+|\/+$/g, '');
    const home = seg === '' || (LANGS as string[]).includes(seg); // "/" or "/hi", "/raj"… (not "/faq")
    const id = setTimeout(() => setEngaged(true), home ? HOME_MS : ENGAGED_MS);
    return () => clearTimeout(id);
  }, []);
  return engaged;
}

function useServiceWorker() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    // npm run dev gets a worker that caches nothing, so the install pop-up still works while developing.
    const file = process.env.NODE_ENV === 'production' ? '/sw.js' : '/sw-dev.js';
    let reg: ServiceWorkerRegistration | undefined;
    let reloading = false;
    // Reload only when the person pressed "Update". The very first install also takes control of the page
    // (clients.claim), and reloading then would throw away whatever they were typing.
    const watch = (r: ServiceWorkerRegistration) => {
      if (r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
      r.addEventListener('updatefound', () => {
        const sw = r.installing;
        sw?.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
    };
    navigator.serviceWorker.register(file).then((r) => {
      reg = r;
      watch(r);
    }).catch(() => {});
    const onControl = () => {
      if (reloading || sessionStorage.getItem(UPDATING) !== '1') return;
      sessionStorage.removeItem(UPDATING);
      reloading = true;
      window.location.reload();
    };
    const onVisible = () => document.visibilityState === 'visible' && reg?.update().catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', onControl);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControl);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return {
    waiting,
    update: () => {
      sessionStorage.setItem(UPDATING, '1');
      waiting?.postMessage('SKIP_WAITING');
    },
  };
}

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function PwaClient({ labels, raised }: { labels: PwaLabels; raised?: boolean }) {
  const install = useInstall();
  const engaged = useEngaged();
  const sw = useServiceWorker();
  const online = useOnline();
  const [hidden, setHidden] = useState(true);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setHidden(snoozed());
  }, []);

  const iosSafari = install.ios && typeof navigator !== 'undefined' && !/crios|fxios|edgios/i.test(navigator.userAgent);
  const offer = mounted && engaged && !hidden && !install.installed && (install.canPrompt || iosSafari);

  function later() {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
    } catch {}
    setHidden(true);
  }

  if (!mounted) return null;
  return createPortal(
    <>
    {/* The install offer: at the top of the screen, where it is seen first */}
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[85] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+12px)] print:hidden md:justify-end md:px-6 md:pt-20">
      {offer && (
        <section className="pointer-events-auto w-full max-w-md animate-fade-up rounded-3xl ring-1 ring-black/5 border border-line bg-white p-5 shadow-lift" role="dialog" aria-labelledby="pwa-title" data-testid="install-sheet">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" className="h-14 w-14 shrink-0 rounded-2xl" />
            <div className="min-w-0 flex-1">
              <h2 id="pwa-title" className="text-[17px] font-semibold text-ink">{labels.title}</h2>
              <p className="mt-1 text-[14px] leading-snug text-ink-soft">{labels.body}</p>
            </div>
            <button type="button" onClick={later} aria-label={labels.later} className="-me-2 -mt-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-black/[.05]">
              <X className="h-5 w-5" />
            </button>
          </div>
          {install.canPrompt ? (
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={later} className="h-12 flex-1 rounded-full border border-line-strong font-semibold text-ink" data-testid="install-later">{labels.later}</button>
              <button type="button" onClick={() => install.prompt().then(later)} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-brand font-semibold text-white" data-testid="install-btn">
                <Download className="h-5 w-5" /> {labels.install}
              </button>
            </div>
          ) : (
            <>
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-paper-light p-3 text-[14px] text-ink" data-testid="install-ios">
                <Share className="h-5 w-5 shrink-0 text-brand" /> {labels.ios}
              </p>
              <button type="button" onClick={later} className="mt-3 h-11 w-full rounded-full border border-line-strong font-semibold text-ink" data-testid="install-later">{labels.later}</button>
            </>
          )}
        </section>
      )}
    </div>
    <div className={`pointer-events-none fixed inset-x-0 bottom-0 z-[75] flex flex-col items-center gap-2 px-3 print:hidden ${raised ? 'pb-[calc(env(safe-area-inset-bottom)+76px)] lg:pb-3' : 'pb-[calc(env(safe-area-inset-bottom)+12px)]'}`}>
      {!online && (
        <p className="pointer-events-auto flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-white shadow-lift" role="status" data-testid="offline-note">
          <WifiOff className="h-4 w-4" /> {labels.offline}
        </p>
      )}
      {sw.waiting && (
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink p-3 ps-4 text-white shadow-lift" role="status" data-testid="update-toast">
          <RefreshCw className="h-5 w-5 shrink-0 text-white/80" />
          <p className="flex-1 text-[14px] font-medium">{labels.update}</p>
          <button type="button" onClick={sw.update} className="h-10 rounded-full bg-white px-4 text-[14px] font-semibold text-ink" data-testid="update-btn">
            {labels.updateBtn}
          </button>
        </div>
      )}
    </div>
    </>,
    document.body,
  );
}

/** For pages inside the app (labels from the client dictionary). */
export function ServiceWorker({ raised }: { raised?: boolean }) {
  const { t } = useT();
  return (
    <PwaClient
      raised={raised}
      labels={{ title: t('pw.title'), body: t('pw.body'), install: t('pw.install'), later: t('pw.later'), ios: t('pw.ios'), update: t('pw.update'), updateBtn: t('pw.update.btn'), offline: t('pw.offline') }}
    />
  );
}

/** "Install the app" card at the top of the footer: shown only when this browser can install it. */
export function InstallCard({ labels }: { labels: Pick<PwaLabels, 'title' | 'body' | 'install' | 'ios'> }) {
  const install = useInstall();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || install.installed) return null;
  const iosSafari = install.ios && !/crios|fxios|edgios/i.test(navigator.userAgent);
  if (!install.canPrompt && !iosSafari) return null;
  return (
    <div className="mb-10 flex flex-col gap-4 rounded-3xl bg-white/[.07] p-5 ring-1 ring-white/10 sm:flex-row sm:items-center md:mb-14" data-testid="footer-install">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/mark-192.webp" alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-semibold text-white">{labels.title}</p>
        <p className="mt-1 text-[14px] leading-snug text-white/70">{install.canPrompt ? labels.body : labels.ios}</p>
      </div>
      {install.canPrompt && (
        <button type="button" onClick={() => install.prompt()} className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-[#0B3D36] hover:bg-white/90" data-testid="footer-install-btn">
          <Download className="h-5 w-5" /> {labels.install}
        </button>
      )}
    </div>
  );
}

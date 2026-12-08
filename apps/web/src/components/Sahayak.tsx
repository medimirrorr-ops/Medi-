'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, MessageCircleHeart, Phone, RotateCcw, SendHorizontal, Siren, Stethoscope, Volume2, VolumeX, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { isLang, localeInfo, type Lang } from '@/i18n/config';
import { speak, speechSupported, stop } from '@/lib/speech';
import { SkinPic } from '@/components/SkinPic';
import { CHIP_TOPICS, sahayakLabels, TOPICS, type SahayakLabels, type Topic } from '@/lib/sahayak';

/**
 * Sahayak: a helper that answers "how do I…" questions about MediMirror in the page language and reads its answers
 * aloud. When the person changes the language, Sahayak greets them in the new language. Works without an AI key
 * (answers from the translated help topics) and without an account. Never diagnoses; emergencies → 108 / 112.
 */
type Near = { id: string; name: string; facility: string; city: string; specialty: string; distance_km: number };
/** A skin knowledge-base entry (general information from a textbook summary, never a diagnosis). */
type Cond = {
  id: string; urgency: 'emergency' | 'soon' | 'doctor' | 'watch'; contagious: string; pic: string; lang: 'en' | 'hi';
  name: string; what: string; looks: string; when: string; tips: string; source: string;
};
type Msg = { role: 'user' | 'assistant'; text: string; emergency?: boolean; doctors?: Near[]; conditions?: Cond[]; id: number };
type Reply = { answer: string | null; source: 'ai' | 'help'; topic: string; emergency: boolean; doctors?: Near[]; conditions?: Cond[] };

const CHAT = 'mm-sahayak-chat';
const LAST_LANG = 'mm-sahayak-lang';
const VOICE = 'mm-sahayak-voice';
let seq = 0;
const HIDE_ON = ['/app/scan'];

const store = {
  get<T>(k: string, s: Storage | undefined, fallback: T): T {
    try {
      const v = s?.getItem(k);
      return v == null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(k: string, v: unknown, s: Storage | undefined) {
    try {
      s?.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};

/** Turns in-app paths like /doctors into links; everything else stays plain text. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/((?:^|(?<=\s))\/[a-z][a-z0-9\-/]*)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\/[a-z]/.test(p) ? (
          <Link key={i} href={p.replace(/[.,;:]+$/, '')} className="font-semibold text-brand underline underline-offset-2" dir="ltr">
            {p}
          </Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

const URG = ['emergency', 'soon', 'doctor', 'watch'] as const;
const URG_STYLE: Record<Cond['urgency'], string> = {
  emergency: 'bg-urgent text-white',
  soon: 'bg-urgent-bg text-urgent ring-1 ring-urgent-line',
  doctor: 'bg-monitor-bg text-monitor ring-1 ring-monitor-line',
  watch: 'bg-unsure-bg text-unsure ring-1 ring-unsure-line',
};

/** A condition card: drawing, urgency, what it is; "Read more" opens how it looks, when to see a doctor and tips. */
function CondCard({ c, l, lang }: { c: Cond; l: SahayakLabels; lang: Lang }) {
  const [more, setMore] = useState(false);
  const urg = l['kc.urg'].split('|')[URG.indexOf(c.urgency)];
  const foreign = c.lang === 'en' && lang !== 'en'; // no translation of the card text for this language yet
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-white text-start shadow-card" data-testid="sahayak-condition" lang={c.lang} dir="ltr">
      <div dir={localeInfo(lang).dir} className="flex gap-3 p-3">
        <SkinPic pic={c.pic} label={l['kc.pic']} className="h-[68px] w-[90px] shrink-0 overflow-hidden rounded-xl" />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[17px] leading-tight text-ink" lang={c.lang}>{c.name}</h3>
          <p className={clsx('mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold', URG_STYLE[c.urgency])}>{urg}</p>
          {c.contagious === 'yes' && <p className="mt-1 text-[12px] text-ink-soft">{l['kc.spread']}</p>}
        </div>
      </div>
      <div dir={c.lang === 'en' ? 'ltr' : localeInfo(lang).dir} className="space-y-2 px-3 pb-3 text-[14px] leading-snug text-ink">
        {foreign && <p className="text-[12px] text-ink-faint" lang={localeInfo(lang).code} dir={localeInfo(lang).dir}>{l['kc.en']}</p>}
        <p><span className="font-semibold">{l['kc.what']}: </span>{c.what}</p>
        {more && (
          <>
            <p><span className="font-semibold">{l['kc.looks']}: </span>{c.looks}</p>
            <p><span className="font-semibold">{l['kc.when']}: </span>{c.when}</p>
            {c.tips && <p><span className="font-semibold">{l['kc.tips']}: </span>{c.tips}</p>}
          </>
        )}
      </div>
      <div dir={localeInfo(lang).dir} className="flex flex-wrap items-center gap-2 border-t border-line bg-paper-light px-3 py-2">
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex min-h-[40px] items-center gap-1 rounded-full px-2 text-[13.5px] font-semibold text-brand hover:bg-brand-tint" data-testid="condition-more">
          {l['kc.more']} <ChevronDown className={clsx('h-4 w-4 transition', more && 'rotate-180')} />
        </button>
        <Link href="/patient?skin=1" className="ms-auto flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand px-3.5 text-[13.5px] font-semibold text-white hover:bg-brand-dark">
          <Stethoscope className="h-4 w-4" /> {l['kc.book']}
        </Link>
      </div>
      {more && <p dir={localeInfo(lang).dir} className="px-3 pb-2.5 pt-1 text-[11.5px] leading-snug text-ink-faint">{l['kc.src'].replace('{src}', c.source)}</p>}
    </article>
  );
}

function SosCard({ l, compact }: { l: SahayakLabels; compact?: boolean }) {
  return (
    <div className="rounded-2xl border border-urgent-line bg-urgent-bg p-3.5 text-urgent" role="alert">
      {!compact && <p className="text-[15px] font-semibold">{l['sos.body']}</p>}
      <div className={clsx('grid gap-2 sm:grid-cols-2', !compact && 'mt-3')}>
        <a href="tel:108" className="flex items-center justify-center gap-2 rounded-xl bg-urgent px-3 py-2.5 text-[15px] font-bold text-white shadow-sm" data-testid="call-108">
          <Phone className="h-4 w-4" /> {l['sos.108']}
        </a>
        <a href="tel:112" className="flex items-center justify-center gap-2 rounded-xl border border-urgent/40 bg-white px-3 py-2.5 text-[15px] font-bold">
          <Phone className="h-4 w-4" /> {l['sos.112']}
        </a>
      </div>
      {!compact && (
        <p className="mt-3 text-[13px] leading-snug">
          {l['sos.mind']} <a href="tel:14416" className="font-bold underline">14416</a>
        </p>
      )}
    </div>
  );
}

export function Sahayak({ labels: l, lang, raised }: { labels: SahayakLabels; lang: Lang; raised?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<boolean | null>(null);
  const [voice, setVoice] = useState(true);
  const [canSpeak, setCanSpeak] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const say = useCallback(
    (text: string, id: number | null = null) => {
      if (!speechSupported()) return;
      setSpeakingId(id);
      speak(text, lang, () => setSpeakingId(null));
    },
    [lang],
  );

  // Restore this tab's conversation and the voice preference.
  useEffect(() => {
    setMounted(true);
    setCanSpeak(speechSupported());
    setVoice(store.get(VOICE, window.localStorage, true));
    setMsgs(store.get<Msg[]>(CHAT, window.sessionStorage, []));
  }, []);
  useEffect(() => store.set(CHAT, msgs.slice(-30), window.sessionStorage), [msgs]);

  // The language changed (here or on another page): greet in the new language, aloud if voice is on.
  useEffect(() => {
    const prev = store.get<string | null>(LAST_LANG, window.localStorage, null);
    store.set(LAST_LANG, lang, window.localStorage);
    if (!prev || prev === lang || !isLang(prev)) return;
    const greet = l['as.greet'].replace('{lang}', localeInfo(lang).name);
    setMsgs((m) => (m.length ? [...m, { role: 'assistant', text: greet, id: ++seq }] : m));
    setToast(greet);
    if (store.get(VOICE, window.localStorage, true)) say(greet);
    const id = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    if (!open) return;
    setToast(null);
    if (ai === null)
      fetch('/api/v1/assistant', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { ai: false }))
        .then((d) => setAi(!!d.ai))
        .catch(() => setAi(false));
    setTimeout(() => field.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, ai]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy, open]);

  useEffect(() => () => stop(), []);

  const add = (m: Omit<Msg, 'id'>) => {
    const msg = { ...m, id: ++seq };
    setMsgs((x) => [...x, msg]);
    return msg;
  };

  async function ask(text: string, chipTopic?: Topic) {
    const q = text.trim();
    if (!q || busy) return;
    setInput('');
    const history = msgs.slice(-8).map(({ role, text: t }) => ({ role, content: t.slice(0, 1500) }));
    add({ role: 'user', text: q });
    setBusy(true);
    let reply: { text: string; emergency: boolean; doctors?: Near[]; conditions?: Cond[] };
    try {
      const r = await fetch('/api/v1/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin', // signed in: the answer can list the nearest verified doctors
        body: JSON.stringify({ message: q.slice(0, 1000), lang, page: path, history }),
      });
      if (r.status === 429) reply = { text: l['as.limit'], emergency: false };
      else if (!r.ok) throw new Error(String(r.status));
      else {
        const d = (await r.json()) as Reply;
        const topic = (TOPICS as readonly string[]).includes(d.topic) ? (d.topic as Topic) : 'general';
        const conditions = d.conditions?.length ? d.conditions : undefined;
        reply = { text: d.answer ?? l[`as.t.${topic}`], emergency: d.emergency, doctors: d.doctors?.length ? d.doctors : undefined, conditions };
      }
    } catch {
      reply = chipTopic ? { text: l[`as.t.${chipTopic}`], emergency: false } : { text: l['as.error'], emergency: false };
    }
    setBusy(false);
    const m = add({ role: 'assistant', text: reply.text, emergency: reply.emergency, doctors: reply.doctors, conditions: reply.conditions });
    if (voice) say(reply.text, m.id);
  }

  const chips = l['as.chips'].split('|');
  const showChips = msgs.filter((m) => m.role === 'user').length === 0;
  const toggleVoice = () => {
    const v = !voice;
    setVoice(v);
    store.set(VOICE, v, window.localStorage);
    if (!v) (stop(), setSpeakingId(null));
  };

  if (!mounted || HIDE_ON.some((p) => path.startsWith(p))) return null; // camera screens need the whole display

  const bottom = raised ? 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))] md:bottom-6';

  // Rendered into <body> so no page section (hero art, sticky headers) can sit above it.
  return createPortal(
    <div data-noread className="print:hidden" lang={localeInfo(lang).code} dir={localeInfo(lang).dir}>
      {/* Greeting after a language change */}
      {toast && !open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={clsx('fixed end-4 z-[60] max-w-[300px] animate-fade-up rounded-2xl rounded-ee-md bg-white p-3.5 text-start text-[15px] leading-snug text-ink shadow-lift ring-1 ring-line md:end-6', raised ? 'bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-24' : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-24')}
          data-testid="sahayak-greet"
        >
          {toast}
        </button>
      )}

      {!open && (
        <button
          ref={opener}
          type="button"
          onClick={() => setOpen(true)}
          className={clsx(
            'fixed end-4 z-[60] flex h-14 items-center gap-2 rounded-full bg-brand ps-4 pe-5 font-semibold text-white shadow-lift transition hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 active:scale-[.97] md:end-6',
            bottom,
          )}
          aria-haspopup="dialog"
          data-testid="sahayak-open"
        >
          <MessageCircleHeart className="h-6 w-6" />
          <span className="text-[15px]">{l['as.open']}</span>
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={l['as.title']}
          className="fixed inset-x-0 bottom-0 z-[70] flex max-h-[88dvh] animate-fade-up flex-col overflow-hidden rounded-t-3xl bg-paper-light shadow-lift ring-1 ring-line md:inset-x-auto md:bottom-6 md:end-6 md:h-[620px] md:max-h-[calc(100dvh-3rem)] md:w-[400px] md:rounded-3xl"
          data-testid="sahayak"
        >
          <header className="flex items-center gap-3 bg-brand px-4 py-3 text-white">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">
              <MessageCircleHeart className="h-6 w-6" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl leading-tight">{l['as.title']}</h2>
              <p className="truncate text-[13px] text-white/80">{l['as.sub']}</p>
            </div>
            {canSpeak && (
              <button type="button" onClick={toggleVoice} aria-pressed={voice} aria-label={voice ? l['as.voice.on'] : l['as.voice.off']} title={voice ? l['as.voice.on'] : l['as.voice.off']} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15">
                {voice ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
              </button>
            )}
            {msgs.length > 0 && (
              <button type="button" onClick={() => (stop(), setMsgs([]))} aria-label={l['as.new']} title={l['as.new']} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15">
                <RotateCcw className="h-5 w-5" />
              </button>
            )}
            <button type="button" onClick={() => (setOpen(false), opener.current?.focus())} aria-label={l['as.close']} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/15" data-testid="sahayak-close">
              <X className="h-5 w-5" />
            </button>
          </header>

          <div ref={list} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            <p className="rounded-xl bg-paper px-3 py-2 text-[12.5px] leading-snug text-ink-soft">
              {l['as.note']} {ai === true ? l['as.note.ai'] : ai === false ? l['as.note.help'] : ''}
            </p>
            <Bubble role="assistant">{l['as.hello']}</Bubble>
            {msgs.map((m) => (
              <div key={m.id} className="space-y-2">
                {m.emergency && <SosCard l={l} />}
                <Bubble
                  role={m.role}
                  action={
                    m.role === 'assistant' && canSpeak ? (
                      <button
                        type="button"
                        onClick={() => (speakingId === m.id ? (stop(), setSpeakingId(null)) : say(m.text, m.id))}
                        aria-label={l['as.speak']}
                        className={clsx('mt-1 flex h-8 w-8 items-center justify-center rounded-full transition', speakingId === m.id ? 'bg-brand text-white' : 'text-ink-faint hover:bg-black/5 hover:text-brand')}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    ) : null
                  }
                >
                  {m.role === 'assistant' ? <Rich text={m.text} /> : m.text}
                </Bubble>
                {m.conditions && (
                  <div className="space-y-2">
                    {m.conditions.map((c) => <CondCard key={c.id} c={c} l={l} lang={lang} />)}
                  </div>
                )}
                {m.doctors && (
                  <ul className="ms-1 space-y-1.5" data-testid="sahayak-doctors">
                    {m.doctors.map((d) => (
                      <li key={d.id}>
                        <a href={`/patient/doctors/${d.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-start transition hover:border-brand">
                          <Stethoscope className="h-5 w-5 shrink-0 text-brand" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] font-semibold text-ink">{d.name}</span>
                            <span className="block truncate text-[12.5px] text-ink-soft">{d.facility}{d.city ? `, ${d.city}` : ''}</span>
                          </span>
                          <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-ink-soft" dir="ltr">{d.distance_km} km</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {busy && (
              <p className="flex items-center gap-2 ps-1 text-sm text-ink-faint" data-testid="sahayak-thinking">
                <span className="flex gap-1">
                  {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-pulse2 rounded-full bg-brand" style={{ animationDelay: `${i * 0.2}s` }} />)}
                </span>
                {l['as.thinking']}
              </p>
            )}
            {showChips && !busy && (
              <div className="flex flex-wrap gap-2 pt-1">
                {chips.map((c, i) => (
                  <button key={c} type="button" onClick={() => ask(c, CHIP_TOPICS[i])} className="rounded-full border border-brand-soft bg-white px-3.5 py-2 text-start text-[14px] font-medium text-brand-deep transition hover:border-brand hover:bg-brand-tint" data-testid="sahayak-chip">
                    {c}
                  </button>
                ))}
                <button type="button" onClick={() => add({ role: 'assistant', text: l['sos.title'], emergency: true })} className="flex items-center gap-1.5 rounded-full border border-urgent-line bg-urgent-bg px-3.5 py-2 text-[14px] font-semibold text-urgent">
                  <Siren className="h-4 w-4" /> {l['sos.btn']}
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex items-end gap-2 border-t border-line bg-white p-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] md:pb-3"
          >
            <textarea
              ref={field}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  ask(input);
                }
              }}
              rows={1}
              maxLength={1000}
              placeholder={l['as.placeholder']}
              aria-label={l['as.placeholder']}
              className="max-h-32 min-h-[48px] flex-1 resize-none rounded-2xl border border-line-strong bg-paper-light px-4 py-3 text-[16px] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
              data-testid="sahayak-input"
            />
            <button type="submit" disabled={!input.trim() || busy} aria-label={l['as.send']} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:opacity-40 rtl:-scale-x-100" data-testid="sahayak-send">
              <SendHorizontal className="h-5 w-5" />
            </button>
          </form>
        </section>
      )}
    </div>,
    document.body,
  );
}

function Bubble({ role, children, action }: { role: 'user' | 'assistant'; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={clsx('flex items-start gap-1', role === 'user' ? 'justify-end' : 'justify-start')}>
      <div
        className={clsx(
          'max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed',
          role === 'user' ? 'rounded-ee-md bg-brand text-white' : 'rounded-es-md bg-white text-ink shadow-card ring-1 ring-line/70',
        )}
        data-testid={role === 'assistant' ? 'sahayak-answer' : undefined}
      >
        {children}
      </div>
      {action}
    </div>
  );
}

/** Sahayak labelled from the client dictionary (inside I18nProvider). */
export function SahayakT({ raised }: { raised?: boolean }) {
  const { t, lang, ready } = useT();
  if (!ready) return null; // wait for the saved language, or a language "change" would be announced on every load
  return <Sahayak labels={sahayakLabels(t)} lang={lang} raised={raised} />;
}

/** Emergency button + sheet for app headers. */
export function SosButton({ labels: l, className }: { labels: SahayakLabels; className?: string }) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className={clsx('relative', className)} data-noread>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-9 items-center gap-1.5 rounded-full bg-urgent px-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#8a2e22]"
        data-testid="sos"
      >
        <Siren className="h-4 w-4" /> <span className="hidden sm:inline">{l['sos.btn']}</span>
        <span className="sm:hidden">108</span>
      </button>
      {open &&
        createPortal(
          // Bottom sheet on phones, centred dialog on larger screens: never cut off at the screen edge.
          <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={l['sos.title']} dir={document.documentElement.dir}>
            <button type="button" className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]" aria-label={l['as.close']} onClick={() => setOpen(false)} tabIndex={-1} />
            <div className="relative w-full max-w-md animate-fade-up rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lift sm:rounded-3xl sm:p-5" data-testid="sos-sheet">
              <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-line sm:hidden" aria-hidden />
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <p className="flex items-center gap-2 font-display text-xl text-ink"><Siren className="h-5 w-5 text-urgent" /> {l['sos.title']}</p>
                <button ref={closeRef} type="button" onClick={() => setOpen(false)} aria-label={l['as.close']} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/[.05]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <SosCard l={l} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function SosButtonT({ className }: { className?: string }) {
  const { t } = useT();
  return <SosButton labels={sahayakLabels(t)} className={className} />;
}

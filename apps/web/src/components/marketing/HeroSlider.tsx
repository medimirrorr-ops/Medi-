'use client';

// Home page hero: what MediMirror does, as a slide show. Slides move by themselves every 5 seconds while the
// hero is on screen; they stop when the person touches, hovers or uses the buttons, and never move for people who
// asked their phone for reduced motion. Swiping works on phones (CSS scroll snap). Only the slider's own strip
// scrolls: the page itself never moves.
import clsx from 'clsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck, Bike, CalendarCheck2, Check, ChevronLeft, ChevronRight, FileText, KeyRound, Lock, MessageCircle,
  Package, Pause, Play, ScanLine, Stethoscope, Store, UserRound, Video, Volume2,
} from 'lucide-react';

export type Slide = { key: 'consult' | 'medicines' | 'skin' | 'helper'; title: string; desc: string };
export type SliderLabels = {
  region: string; prev: string; next: string; go: string; pause: string; play: string;
  video: string; token: string; join: string; ai: string;
  derm: string; verified: string; km: string; // "{n} km away"
  steps: string; // "Sent|Replied|Packed|On the way"
  shop: string; stock: string; code: string; // "Medical shop · {n} km", "{a} of {b} medicines"
  result: string; private: string; q: string; a: string; listen: string; helper: string;
};

const INTERVAL = 5000;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

/** A small, realistic screen of the app for each slide. Decorative: the slide title and text carry the meaning. */
function Visual({ k, l }: { k: Slide['key']; l: SliderLabels }) {
  if (k === 'consult')
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-card">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#2F6F6B,#163836)] text-white"><Stethoscope className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">{l.derm}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-soft">
              <span className="inline-flex items-center gap-1 font-semibold text-low"><BadgeCheck className="h-3.5 w-3.5" />{l.verified}</span>
              <span>{fill(l.km, { n: '2.4' })}</span>
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-monitor-bg px-2.5 py-1 text-[12px] font-bold text-[#7A4D0E] ring-1 ring-monitor-line">{l.token}</span>
        </div>
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0F4D43,#1F6F61_55%,#2F8F78)]">
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/15 ring-4 ring-white/10"><UserRound className="h-10 w-10 text-white/90" /></span>
          </div>
          <span className="absolute end-3 top-3 flex h-16 w-12 items-center justify-center rounded-xl bg-white/20 ring-1 ring-white/30"><UserRound className="h-6 w-6 text-white" /></span>
          <span className="absolute start-3 top-3 flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-white">
            <CalendarCheck2 className="h-3.5 w-3.5" /> {l.video} · 10:30
          </span>
          <span className="absolute inset-x-0 bottom-3 mx-auto flex w-max max-w-[90%] items-center gap-2 truncate rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-brand-deep shadow-lift">
            <Video className="h-4 w-4 shrink-0" /> {l.join}
          </span>
        </div>
      </div>
    );
  if (k === 'medicines') {
    const steps = l.steps.split('|');
    const icons = [FileText, Store, Package, Bike];
    return (
      <div className="space-y-3.5">
        {/* order tracker: three steps done, the fourth in progress */}
        <ol className="grid grid-cols-4 gap-1">
          {steps.map((s, n) => {
            const Icon = icons[n] ?? Check;
            const done = n < 3;
            return (
              <li key={n} className="relative flex flex-col items-center text-center">
                {n > 0 && <span className={'absolute end-1/2 top-[18px] h-0.5 w-full -translate-y-1/2 bg-brand'} />}
                <span className={clsx('relative flex h-9 w-9 items-center justify-center rounded-full', done ? 'bg-brand text-white' : 'bg-white text-brand ring-2 ring-brand animate-pulse2')}>
                  {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </span>
                <span className={clsx('mt-1.5 text-[11px] leading-tight [overflow-wrap:anywhere]', done ? 'text-ink-soft' : 'font-semibold text-brand-deep')}>{s}</span>
              </li>
            );
          })}
        </ol>
        {/* the shop the patient chose */}
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-card">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-monitor-bg text-monitor"><Store className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-ink">{fill(l.shop, { n: '1.2' })}</p>
            <p className="flex items-center gap-1 text-[12.5px] font-semibold text-low"><Check className="h-3.5 w-3.5 shrink-0" />{fill(l.stock, { a: 3, b: 3 })}</p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-ink-soft" dir="ltr"><Bike className="h-3.5 w-3.5" />₹20 + ₹8/km</p>
          </div>
        </div>
        {/* the delivery code */}
        <div className="flex items-center gap-3 rounded-2xl bg-brand-deep px-3.5 py-3 text-white">
          <KeyRound className="h-5 w-5 shrink-0 text-sun" />
          <span className="min-w-0 flex-1 text-[12px] leading-snug text-white/85">{l.code}</span>
          <span className="flex shrink-0 gap-1" dir="ltr">
            {[4, 8, 2, 1].map((d, n) => (
              <span key={n} className="flex h-8 w-7 items-center justify-center rounded-lg bg-white font-mono text-[16px] font-bold text-brand-deep">{d}</span>
            ))}
          </span>
        </div>
      </div>
    );
  }
  if (k === 'helper')
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-2xl bg-paper-light px-3 py-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white"><MessageCircle className="h-4 w-4" /></span>
          <span className="text-[14px] font-semibold text-ink">{l.helper}</span>
          <span className="ms-auto flex gap-1 text-[11px] font-semibold text-ink-soft">
            {['हिं', 'EN', 'த', 'اردو'].map((x) => <span key={x} className="rounded-md border border-line bg-white px-1.5 py-0.5">{x}</span>)}
          </span>
        </div>
        <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-brand px-3.5 py-2.5 text-[13.5px] leading-snug text-white">{l.q}</p>
        <div className="w-fit max-w-[88%] rounded-2xl rounded-es-md border border-line bg-white px-3.5 py-2.5 shadow-card">
          <p className="text-[13.5px] leading-snug text-ink">{l.a}</p>
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-2.5 py-1 text-[12px] font-semibold text-brand-deep">
            <Volume2 className="h-3.5 w-3.5" />{l.listen}
          </span>
        </div>
      </div>
    );
  return (
    <div className="space-y-3.5">
      <div className="relative mx-auto aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[radial-gradient(circle_at_50%_45%,#C68B6A_0,#B87A58_35%,#A76A4C_70%)]">
        <span className="absolute left-1/2 top-1/2 h-[24%] w-[18%] -translate-x-1/2 -translate-y-1/2 rounded-[45%] bg-[#4A2E22]" />
        <span className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(233,185,73,.85)_0,rgba(208,80,50,.6)_14%,transparent_32%)] mix-blend-screen" />
        <span className="absolute left-1/2 top-1/2 aspect-square h-[62%] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-dashed border-white/85" />
        <span className="absolute start-3 top-3 flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-semibold text-white"><ScanLine className="h-3.5 w-3.5" />{l.ai}</span>
        <span className="absolute inset-x-3 bottom-3 flex items-center gap-1.5 rounded-xl bg-black/35 px-2.5 py-1.5 text-[11.5px] font-medium text-white"><Lock className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{l.private}</span></span>
      </div>
      <div className="flex items-center gap-3 rounded-2xl border border-urgent-line bg-urgent-bg px-3.5 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-urgent text-white"><Stethoscope className="h-4 w-4" /></span>
        <span className="min-w-0 text-[14px] font-semibold text-urgent">{l.result}</span>
      </div>
    </div>
  );
}

export function HeroSlider({ slides, labels: l }: { slides: Slide[]; labels: SliderLabels }) {
  const strip = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hold, setHold] = useState(false); // hovered, focused or touched: wait
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.4 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);

  const go = useCallback((n: number) => {
    const el = strip.current;
    if (!el) return;
    const k = (n + slides.length) % slides.length;
    const rtl = getComputedStyle(el).direction === 'rtl';
    // scrolls the strip only (never the page)
    el.scrollTo({ left: (rtl ? -1 : 1) * k * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    setI(k);
  }, [slides.length]);

  useEffect(() => {
    if (!playing || hold || !visible) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') go(i + 1);
    }, INTERVAL);
    return () => clearInterval(id);
  }, [playing, hold, visible, i, go]);

  const moving = playing && !hold && visible;

  const onScroll = () => {
    const el = strip.current;
    if (!el || !el.clientWidth) return;
    const n = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    if (n !== i) setI(n);
  };

  return (
    <div
      ref={root}
      className="relative mx-auto w-full max-w-[440px]"
      role="region"
      aria-roledescription="carousel"
      aria-label={l.region}
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
      onTouchStart={() => setHold(true)}
      data-testid="hero-slider"
    >
      <div className="absolute -inset-8 -z-10 rounded-full bg-brand/10 blur-3xl" aria-hidden />
      {/* the brand mark, large and faint, behind the card */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/medimirror-mark.webp" alt="" aria-hidden className="pointer-events-none absolute -end-10 -top-14 -z-10 w-56 opacity-[.08] md:-end-16 md:w-72" />
      <div className="overflow-hidden rounded-[28px] border border-line bg-white shadow-lift">
        {/* app bar: the card reads as the MediMirror app */}
        <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-light/70 px-5 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/medimirror-logo.webp" alt="MediMirror" width={1175} height={221} className="h-7 w-auto sm:h-8" />
          <span className="flex gap-1" aria-hidden>
            {[0, 1, 2].map((n) => <span key={n} className="h-1.5 w-1.5 rounded-full bg-ink/20" />)}
          </span>
        </div>
        <div
          ref={strip}
          onScroll={onScroll}
          tabIndex={0}
          aria-label={l.region}
          onKeyDown={(e) => {
            const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
            if (e.key === 'ArrowRight') (e.preventDefault(), go(rtl ? i - 1 : i + 1));
            if (e.key === 'ArrowLeft') (e.preventDefault(), go(rtl ? i + 1 : i - 1));
          }}
          className="flex outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((s, n) => (
            <div
              key={s.key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${n + 1} / ${slides.length}: ${s.title}`}
              aria-hidden={n !== i}
              className="flex w-full shrink-0 snap-center snap-always flex-col p-5 sm:p-6"
              data-testid={`slide-${s.key}`}
            >
              <div aria-hidden className="flex flex-1 flex-col justify-center">
                <Visual k={s.key} l={l} />
              </div>
              <h2 className="mt-5 text-[18px] font-semibold text-ink">{s.title}</h2>
              <p className="mt-1 min-h-[3em] text-[14.5px] leading-snug text-ink-soft">{s.desc}</p>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={() => go(i - 1)} aria-label={l.prev} className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-black/[.05] hover:text-ink" data-testid="slide-prev">
            <ChevronLeft className="h-5 w-5 rtl:-scale-x-100" />
          </button>
          <div className="flex flex-1 items-center justify-center gap-2">
            {slides.map((s, n) => (
              <button
                key={s.key}
                type="button"
                onClick={() => go(n)}
                aria-label={l.go.replace('{n}', String(n + 1))}
                aria-current={n === i}
                className="flex h-10 min-w-[28px] items-center justify-center px-1"
                data-testid="slide-dot"
              >
                <span className={clsx('relative block h-2 overflow-hidden rounded-full transition-all', n === i ? 'w-8 bg-brand/25' : 'w-2 bg-ink/20')}>
                  {n === i && (
                    // fills over the 5 seconds while the slides move by themselves; full when paused
                    <span
                      key={`${i}-${moving}`}
                      className={clsx('absolute inset-0 origin-left rounded-full bg-brand rtl:origin-right', moving && 'animate-[fill_5s_linear_both]')}
                    />
                  )}
                </span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? l.pause : l.play} aria-pressed={!playing} className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-black/[.05] hover:text-ink" data-testid="slide-play">
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button type="button" onClick={() => go(i + 1)} aria-label={l.next} className="flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:bg-black/[.05] hover:text-ink" data-testid="slide-next">
            <ChevronRight className="h-5 w-5 rtl:-scale-x-100" />
          </button>
        </div>
      </div>
    </div>
  );
}

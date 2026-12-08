'use client';

import clsx from 'clsx';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { getAutoRead, readableBlocks, readableText, setAutoRead, speak, speakBlocks, speechSupported, stop } from '@/lib/speech';

export interface NarratorLabels { listen: string; stop: string }

/** The page language, kept up to date when the person switches language without a reload. */
function usePageLang() {
  const [lang, setLang] = useState('en');
  useEffect(() => {
    const html = document.documentElement;
    const read = () => setLang(html.lang || 'en');
    read();
    const obs = new MutationObserver(read);
    obs.observe(html, { attributes: true, attributeFilter: ['lang'] });
    return () => obs.disconnect();
  }, []);
  return lang;
}

/**
 * "Listen" reads the page aloud in English, block by block, highlighting the block being read (the page does not
 * scroll by itself). While it is on, every page the person opens is read too; "Stop" turns it off. It is off on
 * every new visit and starts only when the person presses it. Pages in other languages have no button: the voice
 * is English only, and an English voice cannot read Indian scripts.
 */
export function Narrator({ labels, className, dark, compact }: { labels: NarratorLabels; className?: string; dark?: boolean; compact?: boolean }) {
  const path = usePathname();
  const lang = usePageLang();
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    setSupported(speechSupported());
    setOn(getAutoRead());
    const sync = () => setOn(getAutoRead());
    window.addEventListener('mm-autoread', sync);
    return () => window.removeEventListener('mm-autoread', sync);
  }, []);

  const read = useCallback(async () => {
    const main = document.querySelector('main');
    const blocks = readableBlocks(main);
    const text = blocks.length ? '' : readableText(main);
    if (!blocks.length && !text) return;
    const mark = (el: HTMLElement | null) => {
      document.querySelectorAll('.mm-reading').forEach((x) => x.classList.remove('mm-reading'));
      el?.classList.add('mm-reading');
    };
    // Reading the whole page ends quietly; "on" stays, so the next page is read too.
    if (blocks.length) await speakBlocks(blocks, 'en', mark);
    else await speak(text, 'en');
  }, []);

  // A new page (or a switch to English): read it if Listen is on. Another language: stop.
  useEffect(() => {
    stop();
    if (lang !== 'en' || !getAutoRead()) return;
    const id = setTimeout(read, 900);
    return () => clearTimeout(id);
  }, [path, lang, read]);

  useEffect(() => () => stop(), []);

  if (!supported || lang !== 'en') return null;
  const base = dark ? 'text-white/85 hover:bg-white/10' : 'text-ink-soft hover:bg-black/[.05] hover:text-ink';
  return (
    <div className={clsx('flex items-center', className)} data-noread>
      <button
        type="button"
        onClick={() => {
          const v = !on;
          setAutoRead(v);
          setOn(v);
          if (v) read();
          else stop();
        }}
        className={clsx('flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition', on ? 'bg-brand text-white' : base)}
        aria-pressed={on}
        aria-label={on ? labels.stop : labels.listen}
        data-testid="listen"
      >
        {on ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-[18px] w-[18px]" />}
        <span className={compact ? 'hidden 2xl:inline' : 'hidden sm:inline'}>{on ? labels.stop : labels.listen}</span>
      </button>
    </div>
  );
}

/** Narrator labelled from the client-side dictionary (inside I18nProvider). */
export function NarratorT(props: { className?: string; dark?: boolean; compact?: boolean }) {
  const { t } = useT();
  return <Narrator {...props} labels={{ listen: t('c.listen'), stop: t('c.stop') }} />;
}

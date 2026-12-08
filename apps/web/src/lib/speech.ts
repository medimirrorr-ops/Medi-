'use client';

// Page narration with the browser's own text-to-speech (Web Speech API): free, offline on most Android phones,
// and nothing is sent to a server by us. Rajasthani and Bhojpuri have no TTS voices anywhere, so they use a
// Hindi voice (both are written in Devanagari and a Hindi voice reads them understandably).
import { isLang, localeInfo } from '@/i18n/config';

const KEY = 'mm-autoread';
const FALLBACK: Record<string, string[]> = { raj: ['hi'], bho: ['hi'], as: ['bn', 'hi'], or: ['hi'], ur: ['hi'] };

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// "Listen" stays on while the person moves between pages, and is off again on their next visit.
export const getAutoRead = () => typeof window !== 'undefined' && sessionStorage.getItem(KEY) === '1';
export function setAutoRead(on: boolean) {
  sessionStorage.setItem(KEY, on ? '1' : '0');
  window.dispatchEvent(new Event('mm-autoread'));
}

function voices(): Promise<SpeechSynthesisVoice[]> {
  const v = speechSynthesis.getVoices();
  if (v.length) return Promise.resolve(v);
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

/** Best voice for an app language code. `exact` is false when we had to fall back to another language. */
export async function pickVoice(code: string): Promise<{ voice: SpeechSynthesisVoice | null; tag: string; exact: boolean }> {
  const lang = isLang(code) ? code : 'en';
  const tag = localeInfo(lang).intl;
  const all = await voices();
  const find = (prefix: string) =>
    all.find((v) => v.lang.toLowerCase().replace('_', '-') === `${prefix}-in`) ?? all.find((v) => v.lang.toLowerCase().startsWith(prefix));
  const own = lang === 'raj' || lang === 'bho' ? null : find(lang);
  if (own) return { voice: own, tag: own.lang, exact: true };
  for (const f of [...(FALLBACK[lang] ?? []), 'en']) {
    const v = find(f);
    if (v) return { voice: v, tag: v.lang, exact: false };
  }
  return { voice: null, tag, exact: false };
}

/** Readable text of an element: skips hidden things, nav, buttons' icons, and anything marked data-noread. */
export function readableText(root: Element | null, max = 1800): string {
  if (!root) return '';
  const parts: string[] = [];
  const walk = (el: Element) => {
    if (el.closest('[data-noread],nav,script,style,svg,select,[aria-hidden=true]') && el !== root) return;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE) {
        const s = n.textContent?.replace(/\s+/g, ' ').trim();
        if (s) parts.push(s);
      } else if (n.nodeType === Node.ELEMENT_NODE) {
        const e = n as Element;
        if (/^(H[1-6]|P|LI|BUTTON|A|LABEL|DT|DD|DIV|SECTION)$/.test(e.tagName)) parts.push('\n');
        walk(e);
      }
    }
  };
  walk(root);
  const text = parts.join(' ').replace(/ *\n[\n ]*/g, '. ').replace(/([.!?।۔])\s*\.\s/g, '$1 ').replace(/^\.\s*/, '');
  return text.length > max ? text.slice(0, text.lastIndexOf(' ', max)) + '…' : text;
}

const BLOCKS = 'h1,h2,h3,h4,p,li,dt,dd,summary,figcaption,label,th,td,blockquote';

/** The page as readable blocks (headings, paragraphs, list items…), in order, so the one being read can be shown. */
export function readableBlocks(root: Element | null, max = 2400): { el: HTMLElement; text: string }[] {
  if (!root) return [];
  const out: { el: HTMLElement; text: string }[] = [];
  let total = 0;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(BLOCKS))) {
    if (el.closest('[data-noread],nav,[aria-hidden=true]')) continue;
    if (el.querySelector(BLOCKS)) continue; // read the innermost blocks only, never the same words twice
    if (!el.getClientRects().length) continue; // hidden
    const text = readableText(el, 600);
    if (!text) continue;
    out.push({ el, text });
    total += text.length;
    if (total > max) break;
  }
  return out;
}

/** Split into sentence groups under 220 characters (long utterances get cut off on Android Chrome). */
const chunk = (text: string) =>
  text.match(/[^.!?।۔\n]+[.!?।۔]*\s*/g)?.reduce<string[]>((acc, s) => {
    const last = acc[acc.length - 1];
    if (last && (last + s).length < 220) acc[acc.length - 1] = last + s;
    else acc.push(s);
    return acc;
  }, []) ?? [text];

let token = 0;

/** Read blocks one after another; onBlock tells which one is being read (null at the end), for highlighting. */
export async function speakBlocks(blocks: { el: HTMLElement; text: string }[], code: string, onBlock: (el: HTMLElement | null) => void, onEnd?: () => void) {
  stop();
  const my = ++token;
  const { voice, tag, exact } = await pickVoice(code);
  const queue = blocks.flatMap((b) => chunk(b.text).map((c) => ({ el: b.el, c })));
  let i = 0;
  const next = () => {
    if (my !== token) return onBlock(null);
    if (i >= queue.length) {
      onBlock(null);
      return onEnd?.();
    }
    const { el, c } = queue[i++];
    onBlock(el);
    const u = new SpeechSynthesisUtterance(c);
    u.lang = tag;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onend = next;
    u.onerror = () => {
      onBlock(null);
      onEnd?.();
    };
    speechSynthesis.speak(u);
  };
  next();
  return { exact };
}

/** Speak text in chunks (long utterances get cut off on Android Chrome). Resolves when done or stopped. */
export async function speak(text: string, code: string, onEnd?: () => void): Promise<{ exact: boolean }> {
  stop();
  const my = ++token;
  const { voice, tag, exact } = await pickVoice(code);
  const chunks = chunk(text);
  let i = 0;
  const next = () => {
    if (my !== token) return;
    if (i >= chunks.length) return onEnd?.();
    const u = new SpeechSynthesisUtterance(chunks[i++]);
    u.lang = tag;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onend = next;
    u.onerror = () => onEnd?.();
    speechSynthesis.speak(u);
  };
  next();
  return { exact };
}

export function stop() {
  token++;
  if (speechSupported()) speechSynthesis.cancel();
  if (typeof document !== 'undefined') document.querySelectorAll('.mm-reading').forEach((x) => x.classList.remove('mm-reading'));
}

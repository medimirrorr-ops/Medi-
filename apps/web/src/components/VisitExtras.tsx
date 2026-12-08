'use client';

// Extras on an appointment page, for both the patient and the doctor: video call link, messages, and (patient) rating.
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, PhoneOff, SendHorizontal, Smartphone, Star, Video } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { api, type Appointment, type ChatMessage } from '@/lib/api';
import { Button } from './ui';
import { FormError, Panel, Textarea, fmtWhen, useAction, useApi } from './care';

// Jitsi reads settings from the room link's #hash: the person's name (so the other side sees who joined), the page
// language, a check of camera and microphone before joining, and a lower picture size for slow mobile data.
const JITSI_LANGS = new Set(['hi', 'mr', 'bn', 'ta', 'te', 'kn', 'ml', 'gu', 'pa', 'or', 'as', 'ur']);
function roomLink(url: string, name: string, lang: string, embedded: boolean) {
  const cfg: Record<string, unknown> = {
    'config.prejoinConfig.enabled': true,
    'config.resolution': 360,
    'config.constraints.video.height.ideal': 360,
    'config.disableDeepLinking': embedded,
    'config.defaultLanguage': JITSI_LANGS.has(lang) ? lang : 'en',
    'userInfo.displayName': name,
  };
  return `${url}#${Object.entries(cfg).map(([k, v]) => `${k}=${encodeURIComponent(JSON.stringify(v))}`).join('&')}`;
}

const EMBED_ORIGIN = process.env.NEXT_PUBLIC_VIDEO_EMBED_ORIGIN || '';

export function VideoPanel({ a, name }: { a: Appointment; name?: string }) {
  const { t, lang } = useT();
  const { me } = useAuth();
  const [inPage, setInPage] = useState(false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => setMobile(/android|iphone|ipad/i.test(navigator.userAgent)), []);
  if (a.mode !== 'video' || a.status === 'cancelled' || a.status === 'no_show') return null;
  const url = a.video_url;
  const canEmbed = !!url && !!EMBED_ORIGIN && url.startsWith(EMBED_ORIGIN + '/');
  const who = name ?? me?.name ?? '';
  // The Jitsi Meet app opens the same room from its own link scheme (org.jitsi.meet://host/room)
  const appLink = url ? url.replace(/^https:\/\//, 'org.jitsi.meet://') : '';
  return (
    <Panel title={<span className="flex items-center gap-2"><Video className="h-5 w-5 text-brand" />{t('ap.video.title')}</span>}>
      {url ? (
        <div className="space-y-3">
          {inPage ? (
            <div className="space-y-3" data-testid="video-frame">
              <iframe
                src={roomLink(url, who, lang, true)}
                title={t('ap.video.title')}
                allow="camera; microphone; fullscreen; display-capture; autoplay"
                className="h-[70dvh] min-h-[420px] w-full rounded-2xl border border-line bg-ink"
              />
              <Button variant="danger" icon={PhoneOff} onClick={() => setInPage(false)} data-testid="video-leave">{t('ap.video.leave')}</Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {canEmbed && (
                <Button size="lg" icon={Video} onClick={() => setInPage(true)} data-testid="video-here">{t('ap.video.here')}</Button>
              )}
              <a
                href={roomLink(url, who, lang, false)}
                target="_blank"
                rel="noopener"
                className={clsx('inline-flex h-14 items-center gap-2 rounded-full px-6 text-base font-semibold transition', canEmbed ? 'border border-line-strong bg-white text-ink hover:border-ink-faint' : 'bg-brand text-white shadow-lift hover:bg-brand-dark')}
                data-testid="video-join"
              >
                <Video className="h-5 w-5" /> {canEmbed ? t('ap.video.newtab') : t('ap.video.join')}
              </a>
              {mobile && (
                <a href={appLink} className="inline-flex h-14 items-center gap-2 rounded-full border border-line-strong bg-white px-5 text-[15px] font-semibold text-ink" data-testid="video-app">
                  <Smartphone className="h-5 w-5" /> {t('ap.video.app')}
                </a>
              )}
            </div>
          )}
          <p className="text-[14px] text-ink-soft">{t('ap.video.check')}</p>
          <p className="text-[14px] text-ink-soft">{t('ap.video.tip')}</p>
        </div>
      ) : (
        <p className="text-[15px] text-ink-soft" data-testid="video-wait">{t('ap.video.wait')}</p>
      )}
    </Panel>
  );
}

export function ChatPanel({ a }: { a: Appointment }) {
  const { t, lang } = useT();
  const q = useApi<ChatMessage[]>(`/appointments/${a.id}/messages`, 12000);
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  const box = useRef<HTMLDivElement>(null);
  const closed = a.status === 'cancelled' || a.status === 'no_show';

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [q.data?.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    const m = await run(() => api<ChatMessage>(`/appointments/${a.id}/messages`, { body: { body } }));
    if (m) {
      setText('');
      q.setData([...(q.data ?? []), m]);
    }
  }

  const list = q.data ?? [];
  return (
    <Panel title={<span className="flex items-center gap-2"><MessageSquareText className="h-5 w-5 text-brand" />{t('ap.chat')}</span>}>
      <div ref={box} className="max-h-80 space-y-2 overflow-y-auto pe-1" aria-live="polite" data-testid="chat">
        {list.length === 0 && <p className="text-[15px] text-ink-soft">{t('ap.chat.empty')}</p>}
        {list.map((m) => (
          <div key={m.id} className={clsx('flex', m.mine ? 'justify-end' : 'justify-start')}>
            <div className={clsx('max-w-[85%] rounded-2xl px-3.5 py-2', m.mine ? 'rounded-ee-md bg-brand text-white' : 'rounded-es-md bg-paper text-ink')}>
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{m.body}</p>
              <p className={clsx('mt-0.5 text-[11px]', m.mine ? 'text-white/75' : 'text-ink-faint')}>{fmtWhen(m.created_at, lang, { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</p>
            </div>
          </div>
        ))}
      </div>
      {closed ? (
        <p className="mt-3 text-sm text-ink-faint">{t('ap.chat.closed')}</p>
      ) : (
        <form onSubmit={send} className="mt-3 flex items-end gap-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1000} placeholder={t('ap.chat.ph')} aria-label={t('ap.chat.ph')} className="min-h-[48px] flex-1" data-testid="chat-input" />
          <button type="submit" disabled={busy || !text.trim()} aria-label={t('ap.chat.send')} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-dark disabled:opacity-40 rtl:-scale-x-100" data-testid="chat-send">
            <SendHorizontal className="h-5 w-5" />
          </button>
        </form>
      )}
      <FormError>{error}</FormError>
      <p className="mt-2 text-[12.5px] text-ink-faint">{t('ap.chat.note')}</p>
    </Panel>
  );
}

export function Stars({ value, onChange, size = 'h-8 w-8' }: { value: number; onChange?: (n: number) => void; size?: string }) {
  const { t } = useT();
  return (
    <div className="flex gap-1" role={onChange ? 'radiogroup' : 'img'} aria-label={t('ap.stars', { n: value })}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={t('ap.stars', { n })} onClick={() => onChange(n)} className="rounded-lg p-0.5 transition hover:scale-110" data-testid={`star-${n}`}>
            <Star className={clsx(size, n <= value ? 'fill-sun text-sun' : 'text-line-strong')} />
          </button>
        ) : (
          <Star key={n} className={clsx(size, n <= value ? 'fill-sun text-sun' : 'text-line-strong')} aria-hidden />
        ),
      )}
    </div>
  );
}

export function ReviewPanel({ a, onDone }: { a: Appointment; onDone: () => void }) {
  const { t } = useT();
  const [stars, setStars] = useState(a.review?.stars ?? 0);
  const [text, setText] = useState(a.review?.text ?? '');
  const { busy, error, run } = useAction();
  if (a.status !== 'completed') return null;
  if (a.review)
    return (
      <Panel title={t('ap.review')}>
        <Stars value={a.review.stars} />
        <p className="mt-2 text-[15px] text-ink-soft" data-testid="review-done">{t('ap.review.done', { n: a.review.stars })}</p>
      </Panel>
    );
  return (
    <Panel title={t('ap.review')}>
      <p className="mb-3 text-[14px] text-ink-soft">{t('ap.review.sub')}</p>
      <Stars value={stars} onChange={setStars} />
      <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t('ap.review.ph')} className="mt-3" />
      <FormError>{error}</FormError>
      <Button
        className="mt-3"
        icon={Star}
        disabled={!stars || busy}
        onClick={async () => (await run(() => api(`/appointments/${a.id}/review`, { body: { stars, text } }))) && onDone()}
        data-testid="review-send"
      >
        {t('ap.review.btn')}
      </Button>
    </Panel>
  );
}

// The one Novu workflow, "medimirror-notice". The API triggers it for every MediMirror notification (see
// services/api/app/novu.py); this file writes the words, in the person's language, from the same translations the
// app's own notifications page uses. Steps: the in-app inbox, then email (Novu skips email for people who gave none).
// Sync it to Novu Cloud with `npx novu@latest sync` (see docs/NOVU.md).
import { workflow } from '@novu/framework';
import { getT } from '@/i18n/server';
import { LANGS, localeInfo, type Lang } from '@/i18n/config';

type Vars = Record<string, string | number | boolean | null>;

export function noticeText(kind: string, lang: string, data: Vars) {
  const l = (LANGS as string[]).includes(lang) ? (lang as Lang) : 'en';
  const t = getT(l) as (k: string, v?: Record<string, string | number>) => string;
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(data ?? {})) if (v !== null && v !== undefined) vars[k] = typeof v === 'boolean' ? String(v) : v;
  if (typeof vars.start_at === 'string') vars.time = when(vars.start_at, l);
  if (typeof vars.mode === 'string') vars.mode = t(`or.mode.${vars.mode}`);
  const key = `n.${kind}`;
  const body = t(key, vars);
  return { body: body === key ? t('c.notifications') : body, subject: `MediMirror: ${t('c.notifications')}` };
}

export const notice = workflow(
  'medimirror-notice',
  async ({ step, payload }) => {
    const { body, subject } = noticeText(payload.kind, payload.lang, payload.data as Vars);
    await step.inApp('inbox', async () => ({
      body,
      redirect: { url: payload.url, target: '_self' as const },
    }));
    await step.email('email', async () => ({
      subject,
      body: `<p style="font:16px/1.5 system-ui,sans-serif;color:#1d2a27">${escapeHtml(body)}</p>
<p><a href="${escapeHtml(payload.url)}" style="display:inline-block;background:#0F4D43;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font:600 15px system-ui,sans-serif">Open MediMirror</a></p>
<p style="font:12px/1.5 system-ui,sans-serif;color:#6b7a76">MediMirror gives guidance, not a diagnosis. In an emergency call 108 or 112.</p>`,
    }));
  },
  {
    name: 'MediMirror notice',
    description: 'Every MediMirror notification: bookings, messages, prescriptions, orders, deliveries, account checks.',
    payloadSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', default: 'message' },
        lang: { type: 'string', default: 'en' },
        url: { type: 'string', default: 'https://medimirror.in/notifications' },
        data: { type: 'object', default: {}, additionalProperties: true },
      },
      required: ['kind', 'url'],
      additionalProperties: false,
    } as const,
  },
);

function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function when(iso: string, lang: Lang) {
  try {
    return new Intl.DateTimeFormat(localeInfo(lang).intl, { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

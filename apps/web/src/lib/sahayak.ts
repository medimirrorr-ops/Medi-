// Labels for the Sahayak helper and the emergency sheet, built from either the server or the client dictionary.
// (Plain module, so server components can call it and pass plain strings to the client component.)
import type { Key } from '@/i18n/en';

export const SAHAYAK_KEYS = [
  'as.open', 'as.title', 'as.sub', 'as.hello', 'as.greet', 'as.placeholder', 'as.send', 'as.close', 'as.new', 'as.note',
  'as.note.ai', 'as.note.help', 'as.voice.on', 'as.voice.off', 'as.speak', 'as.thinking', 'as.error', 'as.limit', 'as.chips',
  'as.t.emergency', 'as.t.book', 'as.t.prescription', 'as.t.medicines', 'as.t.delivery', 'as.t.skin_check', 'as.t.privacy',
  'as.t.account', 'as.t.language', 'as.t.install', 'as.t.general', 'as.t.skin_info',
  'kc.what', 'kc.looks', 'kc.when', 'kc.tips', 'kc.urg', 'kc.spread', 'kc.pic', 'kc.src', 'kc.book', 'kc.more', 'kc.en',
  'sos.btn', 'sos.title', 'sos.body', 'sos.108', 'sos.112', 'sos.mind',
] as const satisfies readonly Key[];

export type SahayakKey = (typeof SAHAYAK_KEYS)[number];
export type SahayakLabels = Record<SahayakKey, string>;

export const sahayakLabels = (t: (k: Key) => string): SahayakLabels =>
  Object.fromEntries(SAHAYAK_KEYS.map((k) => [k, t(k)])) as SahayakLabels;

/** Topics the API can return; each has a translated answer as.t.<topic>. Chips map to these when offline. */
export const TOPICS = ['emergency', 'book', 'prescription', 'medicines', 'delivery', 'skin_check', 'privacy', 'account', 'language', 'install', 'general', 'skin_info'] as const;
export type Topic = (typeof TOPICS)[number];
export const CHIP_TOPICS: Topic[] = ['book', 'medicines', 'skin_check', 'delivery', 'privacy'];

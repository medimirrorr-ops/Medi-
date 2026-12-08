'use client';

import Dexie, { type Table } from 'dexie';
import type { Outcome } from '@core/policy';
import type { Lang } from '@/i18n/config';

export type { Lang };
export type Side = 'front' | 'back';

export interface Spot {
  id: string;
  name: string;
  region: string;
  side: Side;
  x: number; // 0..1 on the body map
  y: number;
  createdAt: number;
}

export interface Quality {
  passed: boolean;
  brightness: number;
  focus: number;
  glare: number;
  lightingOk: boolean;
  focusOk: boolean;
  glareOk: boolean;
}

export interface Scan {
  id: string;
  spotId: string;
  createdAt: number;
  photo: Blob; // square JPEG, 512 px; AES-GCM ciphertext when photoIv is set (always, for scans saved since v2)
  photoIv?: Uint8Array;
  quality: Quality;
  modelVersion: string;
  smokeModel: boolean;
  logits: number[];
  probabilities: Record<string, number>;
  outcome: Outcome;
  reason: string;
  topClass: string;
  topProbability: number;
  urgentScore: number;
  escalated: boolean;
  cam: number[] | null; // normalised Grad-CAM for top class, only if sanity check passed
  camSize: number;
  symptoms: { bleeding: boolean; itching: boolean; changed: boolean };
  sizeMm: number | null; // measured by the user with a ruler; never estimated
  note: string;
  inferenceMs: number;
  source?: 'server' | 'device'; // where the model ran (server: with consent for this one photo; never stored there)
  savedId?: string; // id in the patient's health record, once saved there
}

export interface Settings {
  key: 'app';
  lang: Lang;
  consentAt: number | null;
  onboarded: boolean;
}

interface KeyRow {
  id: string;
  key: CryptoKey;
}

class MediMirrorDB extends Dexie {
  spots!: Table<Spot, string>;
  scans!: Table<Scan, string>;
  settings!: Table<Settings, string>;
  keys!: Table<KeyRow, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      spots: 'id, createdAt',
      scans: 'id, spotId, createdAt',
      settings: 'key',
    });
    this.version(2).stores({ keys: 'id' });
  }
}

// Each account has its own database on the phone ("medimirror-<user id>"), so two people who use the same phone
// never see each other's spots or photos. `db` is a live binding: it changes when another account signs in.
const LEGACY = 'medimirror'; // the single database used before accounts were required
export let db = new MediMirrorDB('medimirror-signed-out'); // never written to: pages that use it require a login
let boundTo = '';

/** Switch to the signed-in account's own database (called by the login state before any page reads it). */
export function bindUser(userId: string) {
  if (!userId || userId === boundTo) return;
  db.close();
  keyPromise = null;
  boundTo = userId;
  db = new MediMirrorDB(`medimirror-${userId}`);
  void adoptLegacy(db);
}

/** Data saved before each account had its own database goes to the first account that opens the app here. */
async function adoptLegacy(target: MediMirrorDB) {
  try {
    if (!(await Dexie.exists(LEGACY))) return;
    const old = new MediMirrorDB(LEGACY);
    await old.open();
    const [spots, scans, settings, keys] = await Promise.all([old.spots.toArray(), old.scans.toArray(), old.settings.toArray(), old.keys.toArray()]);
    const moved = await target.transaction('rw', [target.spots, target.scans, target.settings, target.keys], async () => {
      if (await target.keys.count()) return false; // this account already has its own data and key
      await target.keys.bulkPut(keys); // the photo key moves with the photos (CryptoKey objects can be stored, not read)
      await target.spots.bulkPut(spots);
      await target.scans.bulkPut(scans);
      await target.settings.bulkPut(settings);
      return true;
    });
    old.close();
    if (moved) await Dexie.delete(LEGACY);
  } catch {
    // leave the old database alone if anything fails; nothing is lost
  }
}

export const uid = (p: string) => `${p}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('app')) ?? { key: 'app', lang: 'en', consentAt: null, onboarded: false };
}

export async function saveSettings(patch: Partial<Settings>) {
  const cur = await getSettings();
  await db.settings.put({ ...cur, ...patch, key: 'app' });
}

/** Delete one check (its photo, result and note) from this phone. */
export async function deleteScan(scanId: string) {
  await db.scans.delete(scanId);
}

export async function deleteSpot(spotId: string) {
  await db.transaction('rw', db.spots, db.scans, async () => {
    await db.scans.where('spotId').equals(spotId).delete();
    await db.spots.delete(spotId);
  });
}

export async function deleteEverything() {
  keyPromise = null; // the key is deleted with the database, which makes any copied ciphertext unreadable
  await db.delete();
  await db.open();
  if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('mm-data')) await caches.delete(k);
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(b);
  });

export async function exportEverything(): Promise<Blob> {
  const [spots, scans, settings] = await Promise.all([db.spots.toArray(), db.scans.toArray(), getSettings()]);
  const scansOut = await Promise.all(
    scans.map(async ({ photoIv: _iv, ...s }) => ({ ...s, photo: await blobToDataUrl(await openPhoto({ photo: s.photo, photoIv: _iv })) })),
  );
  const data = { app: 'MediMirror', exportedAt: new Date().toISOString(), settings, spots, scans: scansOut };
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
}

// ── Encryption at rest ─────────────────────────────────────────────────────
// Photos are sealed with AES-256-GCM. The key is generated on this device as non-extractable,
// so script on this origin can use it but nobody can read it out, and it lives in this
// database: copies of the storage files without the browser's key handling are unreadable, and
// "delete everything" destroys it. It does not protect against someone using this unlocked browser.
let keyPromise: Promise<CryptoKey> | null = null;
const KEY_ID = 'photos-v1';

function photoKey(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const found = await db.keys.get(KEY_ID);
    if (found) return found.key;
    const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    // Another tab may have created one meanwhile: keep whichever was stored first.
    return db.transaction('rw', db.keys, async () => {
      const again = await db.keys.get(KEY_ID);
      if (again) return again.key;
      await db.keys.add({ id: KEY_ID, key: fresh });
      return fresh;
    });
  })().catch((e) => {
    keyPromise = null;
    throw e;
  });
  return keyPromise;
}

export async function sealPhoto(plain: Blob): Promise<{ photo: Blob; photoIv: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await photoKey(), await plain.arrayBuffer());
  return { photo: new Blob([ct], { type: 'application/octet-stream' }), photoIv: iv };
}

export async function openPhoto(s: Pick<Scan, 'photo' | 'photoIv'>): Promise<Blob> {
  if (!s.photoIv) return s.photo; // saved before encryption existed
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.photoIv as BufferSource }, await photoKey(), await s.photo.arrayBuffer());
  return new Blob([pt], { type: 'image/jpeg' });
}

/** Encrypts photos saved by older versions. Safe to call repeatedly. */
export async function encryptLegacyPhotos() {
  const plain = await db.scans.filter((s) => !s.photoIv).toArray();
  for (const s of plain) {
    const sealed = await sealPhoto(s.photo);
    await db.scans.update(s.id, sealed);
  }
  return plain.length;
}

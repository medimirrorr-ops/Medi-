// Checks every locale file against en.ts: same keys, same {placeholders}, same number of "|" items,
// *emphasis* markers kept, no untranslated copies of long English strings, no banned claims.
// Usage: node --experimental-strip-types --no-warnings scripts/check-locales.mjs [code ...]
import { readdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n');
const { en } = await import(pathToFileURL(path.join(root, 'en.ts')).href);
const { LANGS } = await import(pathToFileURL(path.join(root, 'config.ts')).href);

// Words that must not appear as claims, per language (lower-cased substring match). Extend with reviewer input.
const BANNED = {
  en: ['benign', 'cancer-free', 'you are safe', 'is safe', 'negative result'],
  hi: ['सौम्य', 'कैंसर-मुक्त', 'कैंसर मुक्त'],
};

const want = process.argv.slice(2);
const files = readdirSync(path.join(root, 'locales')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
const careFiles = readdirSync(path.join(root, 'care', 'locales')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
const moreFiles = readdirSync(path.join(root, 'more', 'locales')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
const siteFiles = readdirSync(path.join(root, 'site', 'locales')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
const codes = want.length ? want : LANGS.filter((l) => l !== 'en');
const ph = (s) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join(',');
const pipes = (s) => (s.match(/\|/g) ?? []).length;
const stars = (s) => (s.match(/\*/g) ?? []).length;

let bad = 0;
for (const code of codes) {
  const errs = [];
  if (!files.includes(code)) {
    console.log(`✗ ${code}: missing src/i18n/locales/${code}.ts`);
    bad++;
    continue;
  }
  if (!careFiles.includes(code)) {
    console.log(`✗ ${code}: missing src/i18n/care/locales/${code}.ts`);
    bad++;
    continue;
  }
  if (!moreFiles.includes(code)) {
    console.log(`✗ ${code}: missing src/i18n/more/locales/${code}.ts`);
    bad++;
    continue;
  }
  if (!siteFiles.includes(code)) {
    console.log(`✗ ${code}: missing src/i18n/site/locales/${code}.ts`);
    bad++;
    continue;
  }
  const dict = {
    ...(await import(pathToFileURL(path.join(root, 'locales', `${code}.ts`)).href)).default,
    ...(await import(pathToFileURL(path.join(root, 'care', 'locales', `${code}.ts`)).href)).default,
    ...(await import(pathToFileURL(path.join(root, 'more', 'locales', `${code}.ts`)).href)).default,
    ...(await import(pathToFileURL(path.join(root, 'site', 'locales', `${code}.ts`)).href)).default,
  };
  for (const k of Object.keys(en)) {
    const v = dict[k];
    if (typeof v !== 'string' || !v.trim()) { errs.push(`missing ${k}`); continue; }
    if (ph(v) !== ph(en[k])) errs.push(`${k}: placeholders ${ph(v) || '-'} ≠ ${ph(en[k]) || '-'}`);
    if (pipes(v) !== pipes(en[k])) errs.push(`${k}: ${pipes(v)} "|" ≠ ${pipes(en[k])}`);
    if (stars(v) !== stars(en[k])) errs.push(`${k}: *emphasis* markers changed`);
    if (k !== 'brand' && /[a-z]{3}/i.test(en[k].replace(/\{[a-z]+\}/g, '')) && en[k].length > 25 && v === en[k]) errs.push(`${k}: still English`);
    for (const w of [...BANNED.en, ...(BANNED[code] ?? [])]) if (v.toLowerCase().includes(w)) errs.push(`${k}: banned word "${w}"`);
  }
  for (const k of Object.keys(dict)) if (!(k in en)) errs.push(`unknown key ${k}`);
  if (errs.length) { bad++; console.log(`✗ ${code}: ${errs.length} problem(s)\n  ` + errs.slice(0, 40).join('\n  ')); }
  else console.log(`✓ ${code}: ${Object.keys(en).length} strings OK`);
}
process.exit(bad ? 1 : 0);

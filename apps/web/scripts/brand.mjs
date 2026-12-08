// Renders the MediMirror logo files from the brand owner's artwork in public/brand/source/:
//   app-icon.png (rounded green square), logo-horizontal.png (mark + "MediMirror" + tagline), mark.png (green M).
// Output: WebP for pages and social cards, PNG where browsers and app stores still require it (PWA icons,
// apple-touch-icon). Run: node scripts/brand.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const pub = join(process.cwd(), 'public');
const out = join(pub, 'brand');
const src = join(out, 'source');

// The app icon, cleaned: the supplied file has a stray mark on its left edge, then transparent margins
const iconCrop = await sharp(join(src, 'app-icon.png')).extract({ left: 70, top: 0, width: 380, height: 433 }).png().toBuffer();
const iconTrim = await sharp(iconCrop).trim({ threshold: 10 }).png().toBuffer();
const { width: iw, height: ih } = await sharp(iconTrim).metadata();
const side = Math.max(iw, ih);
const icon = await sharp(iconTrim).extend({ top: Math.floor((side - ih) / 2), bottom: Math.ceil((side - ih) / 2), left: Math.floor((side - iw) / 2), right: Math.ceil((side - iw) / 2), background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
const glyph = await sharp(join(src, 'mark.png')).trim({ threshold: 10 }).png().toBuffer();
const wordmark = await sharp(join(src, 'logo-horizontal.png')).trim({ threshold: 10 }).png().toBuffer();
const uri = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const mark = uri(icon);

// Fonts from the build (.next or .next-e2e), so no network is needed
function fontCss() {
  for (const dir of ['.next-e2e', '.next']) {
    const cssDir = join(process.cwd(), dir, 'static', 'css');
    if (!existsSync(cssDir)) continue;
    for (const f of readdirSync(cssDir)) {
      const css = readFileSync(join(cssDir, f), 'utf8');
      const faces = (css.match(/@font-face\{[^}]*\}/g) || []).filter((r) => /Fraunces|Plus Jakarta Sans/.test(r) && /u\+00\?\?/.test(r));
      if (faces.length >= 2) return faces.map((r) => r.replace(/url\(\/_next\/static\/media\/([^)]+)\)/, (_, n) => `url(data:font/woff2;base64,${readFileSync(join(process.cwd(), dir, 'static', 'media', n)).toString('base64')})`)).join('\n');
    }
  }
  console.warn('no built fonts found: run a build first; falling back to Georgia/Arial');
  return '';
}

const css = `${fontCss()}
*{margin:0;box-sizing:border-box} body{background:transparent}
.wm{font-family:Fraunces,Georgia,serif;font-weight:600;letter-spacing:-.02em;line-height:1}
.tag{font-family:'Plus Jakarta Sans',Arial,sans-serif;font-weight:500;letter-spacing:.08em;line-height:1}
.row{display:flex;align-items:center}`;

const WORD = (a, b) => `<span class="wm"><span style="color:${a}">Medi</span><span style="color:${b}">Mirror</span></span>`;

const pages = {
  // horizontal lockup on light backgrounds (header, documents)
  // horizontal lockup with the app icon (the supplied wordmark, medimirror-logo.webp, has the plain green M)
  'logo-horizontal': { w: 1400, h: 360, html: `<div class="row" style="height:360px;padding:0 40px;gap:44px">
      <img src="${mark}" style="width:280px;height:280px">
      <div style="width:3px;height:220px;background:#C9DEDA"></div>
      <div><div style="font-size:150px">${WORD('#0F4D43', '#3E9E86')}</div>
      <div class="tag row" style="font-size:40px;color:#1F5550;margin-top:26px;gap:22px"><i style="width:60px;height:3px;background:#1F5550"></i>Your Health, Our Priority<i style="width:60px;height:3px;background:#1F5550"></i></div></div></div>` },
  // stacked lockup on light backgrounds (app splash, print)
  'logo-stacked': { w: 900, h: 760, html: `<div style="height:760px;display:flex;flex-direction:column;align-items:center;justify-content:center">
      <img src="${uri(glyph)}" style="width:380px;margin-bottom:40px">
      <div style="font-size:128px">${WORD('#0F4D43', '#3E9E86')}</div>
      <div class="tag" style="font-size:36px;color:#4C5855;margin-top:30px">Your Health, Our Priority</div></div>` },
  // dark badge (dark backgrounds, social profiles, email signatures)
  'logo-badge-dark': { w: 1240, h: 400, html: `<div class="row" style="width:1240px;height:400px;border-radius:56px;background:linear-gradient(180deg,#235650,#143A36);padding:0 70px;gap:50px">
      <img src="${mark}" style="width:250px;height:250px;filter:drop-shadow(0 0 0 rgba(255,255,255,.4))">
      <div style="width:3px;height:200px;background:rgba(255,255,255,.35)"></div>
      <div><div style="font-size:124px">${WORD('#FFFFFF', '#FFFFFF')}</div>
      <div class="tag" style="font-size:36px;color:rgba(255,255,255,.85);margin-top:28px;text-align:center">Your Health, Our Priority</div></div></div>` },
  // social card (Open Graph / WhatsApp link preview), 1200x630
  'og-image': { w: 1200, h: 630, opaque: true, html: `<div style="width:1200px;height:630px;background:radial-gradient(ellipse at 85% 10%,rgba(47,111,107,.18),transparent 55%),radial-gradient(ellipse at 5% 95%,rgba(233,185,73,.2),transparent 50%),linear-gradient(180deg,#fff,#F4F1EA);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:36px">
      <img src="${uri(wordmark)}" style="width:980px">
      <div class="tag" style="font-size:26px;letter-spacing:.02em;color:#2F6F6B;font-weight:600">Skin check · Doctors · Medicines delivered · 15 Indian languages</div></div>` },
};

const b = await chromium.launch();
const page = await b.newPage({ deviceScaleFactor: 1 });
for (const [name, p] of Object.entries(pages)) {
  await page.setViewportSize({ width: p.w, height: p.h });
  await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${p.html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: !p.opaque, type: 'png' });
  await sharp(png).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, `${name}.webp`));
  console.log(name);
}
await b.close();

// The app icon at the sizes pages use, the plain mark, and the supplied wordmark
for (const sz of [64, 192, 512]) await sharp(icon).resize(sz).webp({ quality: 95, alphaQuality: 100 }).toFile(join(out, `mark-${sz}.webp`));
await sharp(glyph).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 95, alphaQuality: 100 }).toFile(join(out, 'glyph-512.webp'));
await sharp(icon).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, 'medimirror-app-icon.webp'));
await sharp(glyph).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, 'medimirror-mark.webp'));
await sharp(wordmark).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, 'medimirror-logo.webp'));

// PWA and Apple icons: PNG is what manifests and iOS accept everywhere. Maskable/Apple icons get a full-bleed
// green background with the icon inside the safe zone, because the launcher cuts its own shape.
const GREEN = { r: 13, g: 77, b: 67, alpha: 1 };
const bleed = async (size, inner) => sharp({ create: { width: size, height: size, channels: 4, background: GREEN } })
  .composite([{ input: await sharp(icon).resize(inner).png().toBuffer(), gravity: 'center' }]).png();
await sharp(icon).resize(192).png().toFile(join(pub, 'icons', 'icon-192.png'));
await sharp(icon).resize(512).png().toFile(join(pub, 'icons', 'icon-512.png'));
await (await bleed(192, 150)).toFile(join(pub, 'icons', 'maskable-192.png'));
await (await bleed(512, 400)).toFile(join(pub, 'icons', 'maskable-512.png'));
await (await bleed(180, 172)).toFile(join(pub, 'icons', 'apple-touch-icon.png'));
await sharp(icon).resize(256).png().toFile(join(pub, 'favicon-256.png'));
console.log('icons');

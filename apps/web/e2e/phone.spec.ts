// Phone QA (plan v7 phase 5): every public page at common Android sizes and in landscape, in English, Hindi and Urdu
// (right-to-left). Nothing may stick out sideways, and every button, link and field must be big enough to tap.
import { expect, test, type Page } from '@playwright/test';

const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
  { width: 640, height: 360 }, // landscape
];
const MIN_TAP = 24; // WCAG 2.2 target size (AA); our own goal of 44 px is reported, not enforced

/** Public pages from the sitemap (English), plus log-in and sign-up. */
async function publicPaths(page: Page): Promise<string[]> {
  const xml = await (await page.request.get('/sitemap.xml')).text();
  const all = [...new Set([...xml.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1] || '/'))];
  return [...all.filter((p) => !/^\/(hi|raj|bho|mr|pa|gu|bn|as|or|ta|te|kn|ml|ur)(\/|$)/.test(p) && !/^\/doctors\/./.test(p)), '/login', '/signup'];
}

async function audit(page: Page) {
  return page.evaluate((min) => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const wide: string[] = [];
    if (overflow > 0) {
      for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > window.innerWidth + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed') {
          // skip things inside a sideways-scrolling strip: they are meant to be off screen
          let p = el.parentElement, inScroller = false;
          while (p) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { inScroller = true; break; } p = p.parentElement; }
          if (!inScroller) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
        }
      }
    }
    const small: string[] = [];
    const smallish: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary'))) {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      // skip hidden things, and screen-reader-only inputs whose visible label is the tap target
      if (r.width <= 1 || r.height <= 1 || s.visibility === 'hidden' || el.closest('[aria-hidden="true"], [inert]')) continue;
      // links inside running text are exempt (WCAG "inline" exception)
      const inline = el.tagName === 'A' && s.display === 'inline' && el.closest('p, li');
      const label = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`;
      if (!inline && (r.width < min || r.height < min)) small.push(label);
      else if (!inline && Math.min(r.width, r.height) < 40) smallish.push(label);
    }
    return { overflow, wide: wide.slice(0, 5), small, smallish };
  }, MIN_TAP);
}

test('every public page fits the phone and has tappable controls', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone sizes only');
  test.setTimeout(600_000);
  const paths = await publicPaths(page);
  expect(paths.length).toBeGreaterThan(15);
  const problems: string[] = [];
  const notes = new Set<string>();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const lang of ['', '/hi', '/ur']) {
      for (const path of paths) {
        const url = lang && ['/login', '/signup'].includes(path) ? null : lang + (path === '/' && lang ? '' : path);
        if (!url) continue;
        const res = await page.goto(url, { waitUntil: 'load' });
        if (res?.status() === 404) continue;
        await page.waitForTimeout(150);
        const a = await audit(page);
        const where = `${size.width}×${size.height} ${url}`;
        if (a.overflow > 0) problems.push(`${where}: sticks out ${a.overflow}px (${a.wide.join(', ')})`);
        for (const s of a.small) problems.push(`${where}: too small to tap: ${s}`);
        for (const s of a.smallish) notes.add(s);
      }
    }
  }
  if (notes.size) info.annotations.push({ type: 'below 40px (not failing)', description: [...notes].slice(0, 60).join('\n') });
  expect(problems.slice(0, 40)).toEqual([]);
});

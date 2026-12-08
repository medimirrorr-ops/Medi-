// Website → installable app (PWA): manifest, service worker, offline page, install pop-up, update toast.
// Runs against the production build (the service worker is only registered there).
// The update toast is in sw-update.spec.ts (it runs alone, after these).
import { expect, test, type Page } from '@playwright/test';

/** Wait until the service worker controls the page (first visit installs it; it claims the page on activate). */
async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
}

/** Chrome fires beforeinstallprompt when the site is installable; tests fire an equivalent event. */
const FAKE_PROMPT = () => {
  window.addEventListener('load', () => {
    const e = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    e.prompt = async () => {};
    e.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(e);
  });
};

test('manifest: installable, with PNG and maskable icons and shortcuts', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ short_name: 'MediMirror', display: 'standalone', start_url: '/login?source=pwa', scope: '/', theme_color: '#0F4D43' });
  expect(m.id).toBeTruthy();
  const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const i of m.icons) {
    const r = await request.get(i.src);
    expect(r.ok(), i.src).toBe(true);
  }
  expect(m.shortcuts.map((s: { url: string }) => s.url)).toContain('/app/scan?source=pwa');
});

test('service worker: controls the site, never caches /api, shows the offline page', async ({ page, context }) => {
  await page.goto('/');
  await controlled(page);
  await page.goto('/faq'); // now cached by the service worker
  await page.evaluate(() => fetch('/api/v1/stats').then((r) => r.text())); // through the service worker
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(cached).toEqual(expect.arrayContaining(['/offline', '/faq']));
  expect(cached.filter((p) => p.startsWith('/api/'))).toEqual([]); // private data is never stored

  await context.setOffline(true);
  await expect(page.getByTestId('offline-note')).toBeVisible();
  await page.goto('/faq');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // a page seen before still opens
  await page.goto('/how-it-works');
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible(); // never seen: offline page
  await context.setOffline(false);
});

test('install pop-up: comes on the home page after 3 seconds (other pages: after engagement); "Not now" hides it for 3 days', async ({ page }) => {
  await page.addInitScript(FAKE_PROMPT);
  // Another first page: not at once
  await page.goto('/faq');
  await page.waitForTimeout(3500);
  await expect(page.getByTestId('install-sheet')).toHaveCount(0);
  // The home page, opened as a new visit (first page): shortly after it opens
  await page.evaluate(() => sessionStorage.clear());
  await page.goto('/');
  await expect(page.getByText('Open app')).toHaveCount(0); // no app button in the header
  const sheet = page.getByTestId('install-sheet');
  await expect(sheet).toBeVisible({ timeout: 8000 });
  await expect(sheet).toContainText('Install the MediMirror app');
  await expect(sheet.getByTestId('install-btn')).toBeVisible();
  await sheet.getByTestId('install-later').click();
  await expect(sheet).toHaveCount(0);
  const until = await page.evaluate(() => Number(localStorage.getItem('mm-install-snooze-v2')));
  expect(until - Date.now()).toBeGreaterThan(2.9 * 24 * 3600_000);
  expect(until - Date.now()).toBeLessThan(3.1 * 24 * 3600_000);
  await page.goto('/about');
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('install-sheet')).toHaveCount(0);
});

test('install pop-up on iPhone shows the Add to Home Screen steps', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.waitForFunction(() => sessionStorage.getItem('mm-pages')); // the first page has been counted
  await page.goto('/how-it-works');
  await expect(page.getByTestId('install-ios')).toContainText('Add to Home Screen');
  await page.screenshot({ path: 'e2e/screenshots/pwa-install-ios.png' });
  await ctx.close();
});

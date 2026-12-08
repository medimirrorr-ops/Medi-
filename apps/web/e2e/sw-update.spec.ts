// A new version of the app waits until "Update" is pressed, then takes over and removes the old caches.
// Playwright cannot intercept the browser's service-worker update check, so this test changes public/sw.js on
// disk for a moment (and always puts it back). It runs in its own project, after every other test.
import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = join(__dirname, '../public/sw.js');

test('update toast: a new version waits until "Update" is pressed', async ({ page }) => {
  const original = readFileSync(FILE, 'utf8');
  const version = original.match(/const VERSION = '([^']+)'/)![1];
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
  await page.getByRole('heading', { level: 1 }).waitFor();
  try {
    writeFileSync(FILE, original.replace(`'${version}'`, `'${version}-next'`));
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
    const toast = page.getByTestId('update-toast');
    await expect(toast).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).some((k) => !k.includes('-next-')))).toBe(true); // nothing changed yet
    await page.screenshot({ path: 'e2e/screenshots/pwa-update.png' });
    await Promise.all([page.waitForEvent('load'), toast.getByTestId('update-btn').click()]); // takes over, reloads once
    await expect(page.getByTestId('update-toast')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(expect.arrayContaining([`${version}-next-shell`]));
    const keys = await page.evaluate(() => caches.keys());
    expect(keys.every((k) => k.startsWith(`${version}-next-`))).toBe(true); // old caches removed
  } finally {
    writeFileSync(FILE, original);
  }
});

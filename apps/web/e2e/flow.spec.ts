import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const golden = JSON.parse(readFileSync(join(__dirname, '../public/model/golden/golden.json'), 'utf8'));
const shots = (name: string, project: string) => `e2e/screenshots/${project}-${name}.png`;

/** The skin check is part of the logged-in app: register a patient first (email + mobile number, no codes). */
async function registerPatient(page: Page, name: string) {
  await page.goto('/signup?role=patient');
  await page.getByTestId('next').click();
  const n = `9${Date.now().toString().slice(-9)}`;
  await page.getByTestId('email').fill(`p${n}@e2e.test`);
  await page.getByTestId('phone').fill(n);
  await page.getByTestId('next').click();
  await page.getByTestId('name').fill(name);
  await page.getByTestId('password').fill('e2e-password-1');
  await page.getByTestId('next').click();
  await page.getByTestId('consent').check();
  await page.getByTestId('signup-submit').click();
  await expect(page).toHaveURL(/\/patient$/);
}

test('landing page', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Good healthcare');
  await page.screenshot({ path: shots('01-landing', info.project.name), fullPage: true });
});

test('full flow: consent → scan → on-device result → timeline → report → delete all', async ({ page }, info) => {
  test.setTimeout(240_000); // long journey; runs alongside the other tests
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/app');
  await expect(page).toHaveURL(/\/login\?next=%2Fapp/); // login first
  await registerPatient(page, 'Skin Tester');
  await page.goto('/app');
  await page.screenshot({ path: shots('02-onboarding', info.project.name), fullPage: true });
  const start = page.getByRole('button', { name: 'Get started' });
  await expect(start).toBeDisabled();
  await page.getByRole('checkbox').check();
  await start.click();
  await expect(page.getByRole('heading', { name: 'Your skin, tracked over time' })).toBeVisible();
  await page.screenshot({ path: shots('03-home-empty', info.project.name), fullPage: true });

  // Scan: pick a spot on the body map (left forearm area)
  await page.goto('/app/scan');
  const map = page.getByRole('img', { name: 'Where is the spot?' });
  const box = (await map.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.42);
  await expect(page.getByRole('textbox')).toHaveValue(/arm/i);
  await page.screenshot({ path: shots('04-scan-where', info.project.name), fullPage: true });
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Photo step: live camera (fake device) then upload a golden image instead
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shots('05-scan-camera', info.project.name), fullPage: true });
  await page.getByTestId('upload').setInputFiles(join(__dirname, '../public/model/golden', golden.items[0].file));
  // The person frames the spot: drag, then zoom, then use it
  await expect(page.getByTestId('cropper')).toBeVisible();
  const area = (await page.getByTestId('crop-area').boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width / 2 + 30, area.y + area.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  await page.getByTestId('crop-zoom').fill('2');
  await page.screenshot({ path: shots('05b-scan-crop', info.project.name), fullPage: true });
  await page.getByTestId('crop-use').click();
  await expect(page.getByRole('button', { name: 'Retake' })).toBeVisible();
  await page.screenshot({ path: shots('06-scan-preview', info.project.name), fullPage: true });
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  await page.getByRole('radiogroup', { name: /itch/ }).getByRole('radio', { name: 'Yes' }).click();
  await page.screenshot({ path: shots('07-scan-details', info.project.name), fullPage: true });
  const analyze = page.getByRole('button', { name: 'Analyse on this device' });
  await expect(analyze).toBeEnabled({ timeout: 30_000 });
  await analyze.click();
  await page.waitForURL(/\/app\/result\//, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Grad-CAM is shown next to the photo by default (the model passed its sanity check), with a compare slider
  await expect(page.getByTestId('gradcam')).toBeVisible();
  await expect(page.getByTestId('gradcam-overlay')).toHaveCSS('opacity', '0.85');
  await page.getByTestId('gradcam-slider').fill('30');
  await expect(page.getByTestId('gradcam-overlay')).toHaveCSS('opacity', '0.3');
  await expect(page.getByTestId('scan-source')).toContainText('Checked on your phone');
  await page.getByRole('button', { name: 'How we got this' }).click();
  await page.screenshot({ path: shots('08-result', info.project.name), fullPage: true });
  // Save to the health record (consent: the patient presses the button)
  await page.getByTestId('save-record').click();
  await expect(page.getByTestId('saved')).toBeVisible();

  // Second scan of the same spot, then timeline + compare
  await page.getByRole('link', { name: 'Scan again' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByTestId('upload').setInputFiles(join(__dirname, '../public/model/golden', golden.items[1].file));
  await page.getByTestId('crop-use').click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('radiogroup', { name: /bled/ }).getByRole('radio', { name: 'Yes' }).click();
  await page.getByTestId('cloud-consent').check(); // this photo: checked by the MediMirror AI on the server
  await page.getByTestId('analyze').click();
  await page.waitForURL(/\/app\/result\//, { timeout: 30_000 });
  // Bleeding always ends at "see a doctor soon". The "Raised to…" note shows only when the model alone said less,
  // which depends on the trained model, so it is not asserted here.
  await expect(page.getByRole('heading', { name: 'See a doctor soon' })).toBeVisible();
  await expect(page.getByTestId('scan-source')).toContainText('Checked by the MediMirror AI on our server');
  await expect(page.getByTestId('gradcam')).toBeVisible(); // the server sends Grad-CAM too
  // The note can be changed after the check
  await page.getByTestId('note-edit').click();
  await page.getByTestId('note-input').fill('Bled once last week');
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('scan-note')).toContainText('Bled once last week');

  await page.getByRole('link', { name: /View spot timeline/ }).click();
  await expect(page.getByRole('heading', { name: 'Compare' })).toBeVisible();
  await page.screenshot({ path: shots('09-timeline', info.project.name), fullPage: true });

  await page.goto('/app');
  await page.screenshot({ path: shots('10-home', info.project.name), fullPage: true });
  await page.goto('/app/spots');
  await page.screenshot({ path: shots('11-spots', info.project.name), fullPage: true });
  await page.goto('/patient/records');
  await expect(page.getByTestId('record')).toHaveCount(1); // only the scan the patient chose to save
  await page.getByTestId('record-edit').click();
  await page.getByTestId('record-name').fill('Mole on left arm');
  await page.getByTestId('record-note').fill('Itches at night');
  await page.getByTestId('record-save').click();
  await expect(page.getByTestId('record')).toContainText('Mole on left arm');
  await expect(page.getByTestId('record')).toContainText('Itches at night');
  await page.goto('/app/report');
  await page.screenshot({ path: shots('12-report', info.project.name), fullPage: true });

  // Photos are encrypted at rest: ciphertext blob + IV, never a readable JPEG in IndexedDB.
  const stored = await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name ?? '');
    if (names.includes('medimirror')) throw new Error('the old shared database is still there');
    return new Promise<{ n: number; encrypted: number; jpegMagic: number }>((res, rej) => {
        // Each account has its own database on the phone: medimirror-<account id>
        const r = indexedDB.open(names.find((n) => /^medimirror-(?!signed-out)/.test(n))!);
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const q = r.result.transaction('scans').objectStore('scans').getAll();
          q.onsuccess = async () => {
            const rows = q.result as { photo: Blob; photoIv?: Uint8Array }[];
            let jpegMagic = 0;
            for (const x of rows) {
              const b = new Uint8Array(await x.photo.slice(0, 2).arrayBuffer());
              if (b[0] === 0xff && b[1] === 0xd8) jpegMagic++;
            }
            res({ n: rows.length, encrypted: rows.filter((x) => x.photoIv?.length === 12).length, jpegMagic });
          };
        };
    });
  });
  expect(stored).toEqual({ n: 2, encrypted: 2, jpegMagic: 0 });

  // Re-scan reminder downloads a calendar file
  await page.goto('/app/spots');
  await page.locator('a[href^="/app/spots/spot_"]').first().click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('remind').click()]);
  const ics = readFileSync((await dl.path())!, 'utf8');
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('BEGIN:VALARM');

  // One check can be deleted from the phone; the spot keeps the other
  await page.locator('a[href^="/app/result/"]').first().click();
  await page.getByTestId('scan-delete').click();
  await page.getByTestId('scan-delete-yes').click();
  await page.waitForURL(/\/app\/spots\/spot_/);
  await expect(page.locator('a[href^="/app/result/"]')).not.toHaveCount(0);
  expect(await page.locator('a[href^="/app/result/"]').evaluateAll((els) => new Set(els.map((e) => e.getAttribute('href'))).size)).toBe(1);

  // On-device speed is reported from real scans
  await page.goto('/app/settings');
  await expect(page.getByTestId('speed')).toContainText('ms');

  // Hindi
  await page.getByRole('button', { name: /हिन्दी/ }).first().click();
  await expect(page.getByRole('heading', { name: 'सेटिंग्स' })).toBeVisible();
  await page.screenshot({ path: shots('13-settings-hi', info.project.name), fullPage: true });
  await page.goto('/app');
  await page.screenshot({ path: shots('14-home-hi', info.project.name), fullPage: true });

  // Report can be switched to English for the doctor
  await page.goto('/app/report');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.locator('article').getByRole('heading', { name: 'Doctor report' })).toBeVisible();

  // Urdu: right-to-left
  await page.goto('/app/settings');
  await page.getByRole('button', { name: /اردو/ }).first().click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.goto('/app');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ur');
  await page.screenshot({ path: shots('15-home-ur', info.project.name), fullPage: true });
  await page.goto('/app/settings');
  await page.getByRole('button', { name: /हिन्दी/ }).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');

  // Delete everything returns to onboarding
  await page.goto('/app/settings');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'सब कुछ हटाएँ' }).click();
  await page.waitForURL('**/app');
  await expect(page.getByRole('checkbox')).toBeVisible({ timeout: 10_000 });

  expect(errors).toEqual([]);
});

test('golden parity: browser worker reproduces Python logits', async ({ page }) => {
  await page.goto('/');
  const diffs = await page.evaluate(async (items) => {
    const meta = await (await fetch('/model/meta.json')).json();
    const size = meta.input.shape[2];
    const w = new Worker('/workers/inference.js');
    let n = 0;
    const call = (msg: any) =>
      new Promise<any>((res, rej) => {
        const id = ++n;
        const h = (e: MessageEvent) => {
          if (e.data.id !== id) return;
          w.removeEventListener('message', h);
          e.data.ok ? res(e.data) : rej(new Error(e.data.error));
        };
        w.addEventListener('message', h);
        w.postMessage({ ...msg, id });
      });
    await call({ type: 'load' });
    const out: number[] = [];
    for (const it of items) {
      const bmp = await createImageBitmap(await (await fetch('/model/golden/' + it.file)).blob());
      const c = new OffscreenCanvas(size, size);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const px = ctx.getImageData(0, 0, size, size).data;
      const r = await call({ type: 'run', pixels: px, size });
      out.push(Math.max(...r.logits.map((v: number, i: number) => Math.abs(v - it.logits[i]))));
    }
    return out;
  }, golden.items);
  expect(diffs.length).toBe(golden.items.length);
  for (const d of diffs) expect(d).toBeLessThan(golden.tolerance);
});

const LOCALES = ['en', 'hi', 'raj', 'pa', 'gu', 'mr', 'bn', 'ta', 'te', 'kn', 'ml', 'or', 'as', 'ur', 'bho'];

test('landing page renders in every language with hreflang', async ({ page }, info) => {
  for (const l of LOCALES) {
    await page.goto(l === 'en' ? '/' : `/${l}`);
    await expect(page.locator('html')).toHaveAttribute('lang', l);
    await expect(page.locator('html')).toHaveAttribute('dir', l === 'ur' ? 'rtl' : 'ltr');
    const h1 = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
    expect(h1.length).toBeGreaterThan(3);
    if (l !== 'en') expect(h1).not.toContain('Good healthcare');
    expect(await page.locator('link[rel="alternate"][hreflang]').count()).toBe(LOCALES.length + 1);
    if (['pa', 'ur', 'ta', 'raj'].includes(l)) await page.screenshot({ path: shots(`20-landing-${l}`, info.project.name), fullPage: false });
  }
});

test('localized landing hands its language to the app', async ({ page }) => {
  await page.goto('/pa');
  await page.getByTestId('hero-register').click();
  await expect(page).toHaveURL(/\/signup\?lang=pa/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'pa');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/[਀-੿]/); // Gurmukhi
});

test('condition pages exist for every class and language', async ({ page }, info) => {
  await page.goto('/conditions/mel');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Melanoma-like pattern');
  await expect(page.getByText('See a doctor soon').first()).toBeVisible();
  await page.screenshot({ path: shots('21-condition-mel', info.project.name), fullPage: true });
  for (const p of ['/gu/conditions', '/te/conditions/bcc', '/ur/learn/abcde', '/bho/conditions/df']) {
    const r = await page.goto(p);
    expect(r?.status()).toBe(200);
  }
  expect((await page.goto('/xx/conditions'))?.status()).toBe(404);
  expect((await page.goto('/conditions/zzz'))?.status()).toBe(404);
});

test('accessibility: no serious axe violations', async ({ page }) => {
  for (const p of ['/', '/hi', '/ur', '/conditions/mel', '/learn/abcde', '/app', '/for/partners', '/hi/for/shops', '/doctors', '/login', '/signup?role=doctor']) {
    await page.goto(p);
    await page.waitForTimeout(400); // let fade-in animations settle so contrast is measured on final colours
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${p}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

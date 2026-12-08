// The care network end to end, in real browsers: four people on four phones.
// Patient books a doctor → doctor confirms and prescribes → the prescription reaches the nearby shop →
// shop ticks stock → patient chooses home delivery → shop packs → partner accepts, collects with a code,
// delivers with the patient's code → everyone is notified and the partner is paid.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Same values as scripts/e2e-env.mjs (that file is ESM; Playwright loads specs as CommonJS).
const repo = join(__dirname, '..', '..', '..');
const apiDir = join(repo, 'services', 'api');
const python = process.env.PYTHON ?? ['Scripts/python.exe', 'bin/python'].map((p) => join(repo, 'ml', '.venv', p)).find((p) => existsSync(p)) ?? 'python';
const tmp = join(apiDir, '.e2e');
const E2E_ENV = { DATABASE_URL: `sqlite:///${join(tmp, 'e2e.db').split(String.fromCharCode(92)).join('/')}`, UPLOAD_DIR: join(tmp, 'uploads'), APP_ENV: 'test' };

const shots = (name: string) => `e2e/screenshots/care-${name}.png`;
const PW = 'e2e-password-1';
const HOME = { latitude: 28.1289, longitude: 75.3995 }; // a village near Jhunjhunu, Rajasthan

/** Ops step: our team verifies a doctor / shop / partner (python -m app.cli verify <phone>). */
const verify = (phone: string) => execFileSync(python, ['-m', 'app.cli', 'verify', phone], { cwd: apiDir, env: { ...process.env, ...E2E_ENV } });

async function phone(browser: Browser, offset: [number, number], viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({
    viewport,
    hasTouch: viewport.width < 768,
    geolocation: { latitude: HOME.latitude + offset[0], longitude: HOME.longitude + offset[1] },
    permissions: ['geolocation'],
  });
  return ctx.newPage();
}

/** Every schema.org type on the page (all JSON-LD scripts, @graph flattened, nested "about" included). */
async function ldTypes(page: Page): Promise<string[]> {
  const docs = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((x) => JSON.parse(x));
  const out: string[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n['@type']) out.push(...[n['@type']].flat());
    Object.values(n).forEach(walk);
  };
  walk(docs);
  return [...new Set(out)];
}

/** "Forgot password?": sends a one-time code from the open page and types it in (a test server shows the code). */
async function enterCode(page: Page) {
  await page.getByTestId('otp-send').click();
  const text = (await page.getByText(/your code is \d{6}/).textContent()) ?? '';
  await page.getByTestId('otp-code').fill(text.match(/\d{6}/)![0]);
}

/** Registration wizard: role → email + mobile → details → work details (not for patients) → check and agree. */
const mail = (mobile: string) => `u${mobile}@e2e.test`;
async function signup(page: Page, role: string, name: string, mobile: string, extra?: (p: Page) => Promise<void>) {
  await page.goto(`/signup?role=${role}`);
  await expect(page.getByTestId(`role-${role}`)).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('next').click();
  await page.getByTestId('email').fill(mail(mobile));
  await page.getByTestId('phone').fill(mobile);
  if (role === 'doctor') await page.screenshot({ path: shots('00-signup-contact') });
  await page.getByTestId('next').click();
  await page.getByTestId('name').fill(name);
  await page.getByTestId('password').fill(PW);
  await page.getByTestId('locate').click();
  await expect(page.getByTestId('locate')).toContainText('Location saved');
  await page.getByTestId('pincode').fill('333001');
  await page.getByTestId('address').fill(`${name}, ward 4, near the temple`);
  await page.getByTestId('next').click();
  if (role !== 'patient') {
    await extra?.(page);
    await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('review')).toContainText(name);
  await page.getByTestId('consent').check();
  await page.getByTestId('signup-submit').click();
  if (role !== 'patient') {
    await expect(page.getByTestId('pending')).toBeVisible(); // "we are checking your details"
    await page.getByTestId('pending-continue').click();
  }
}

test('care network: book → prescribe → nearby shop → delivery → earnings', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'one browser run is enough for the four-role chain');
  test.setTimeout(240_000);

  // ── Four people sign up ────────────────────────────────────────────────
  const doctor = await phone(browser, [0.01, 0.01]);
  await signup(doctor, 'doctor', 'Dr. Kavita Rao', '9811100001', async (p) => {
    await p.getByTestId('reg').fill('RJ-55555');
    await p.getByTestId('facility').fill('Community Health Centre Bagar');
  });
  await expect(doctor).toHaveURL(/\/doctor$/);
  await expect(doctor.getByTestId('unverified')).toBeVisible(); // cannot act before verification

  const shop = await phone(browser, [0.006, 0.004]); // ~0.8 km from the patient
  await signup(shop, 'shop', 'Mahesh', '9811100002', async (p) => {
    await p.getByTestId('shop-name').fill('Mahesh Medical Hall');
    await p.getByTestId('license').fill('RJ-DL-4242');
  });
  await expect(shop).toHaveURL(/\/shop$/);

  const partner = await phone(browser, [0.003, -0.002]);
  await signup(partner, 'partner', 'Ravi Kumar', '9811100003');
  await expect(partner).toHaveURL(/\/partner$/);

  const patient = await phone(browser, [0, 0]);
  await signup(patient, 'patient', 'Sunita Devi', '9811100004');
  await expect(patient).toHaveURL(/\/patient$/);

  for (const m of ['9811100001', '9811100002', '9811100003']) verify(m);
  for (const p of [doctor, shop, partner]) await p.reload();
  await expect(doctor.getByTestId('unverified')).toHaveCount(0);

  // ── Doctor opens timings for every day, all day (so the test passes at any hour) ──
  await doctor.goto('/doctor/availability');
  for (const d of ['Sun']) await doctor.getByRole('button', { name: d, exact: true }).click();
  await doctor.locator('input[type=time]').first().fill('00:00');
  await doctor.locator('input[type=time]').nth(1).fill('23:45');
  await doctor.getByRole('button', { name: 'Save' }).click();
  await expect(doctor.getByText('Saved')).toBeVisible();

  // Public, indexable doctor profile with schema.org Physician data
  const me = await (await doctor.request.get('/api/v1/auth/me')).json();
  await patient.goto(`/doctors/${me.id}`);
  await expect(patient.getByRole('heading', { level: 1 })).toHaveText('Dr. Kavita Rao');
  expect(await ldTypes(patient)).toEqual(expect.arrayContaining(['Physician', 'MedicalOrganization', 'WebSite']));

  // ── Patient books ─────────────────────────────────────────────────────
  await patient.goto('/patient');
  const card = patient.getByTestId('doctor-card').filter({ hasText: 'Dr. Kavita Rao' });
  await expect(card).toContainText('km away');
  await patient.screenshot({ path: shots('01-patient-find'), fullPage: true });
  await card.getByTestId('book-doctor').click();
  await patient.getByTestId('slot').first().click();
  await patient.getByTestId('bk-reason').fill('Itchy red patch on my arm for 3 weeks');
  await patient.getByTestId('mode-video').click();
  await patient.getByTestId('bk-submit').click();
  await expect(patient.getByText('Please tick the consent box to book.')).toBeVisible(); // consent is required
  await patient.getByTestId('bk-consent').check();
  await patient.screenshot({ path: shots('02-patient-book'), fullPage: true });
  await patient.getByTestId('bk-submit').click();
  await expect(patient.getByTestId('booked')).toBeVisible();

  // The patient's home shows the next visit, "Use my location" and a Google Maps search for doctors not listed here
  await patient.goto('/patient');
  await expect(patient.getByTestId('next-visit')).toContainText('Dr. Kavita Rao');
  await expect(patient.getByTestId('site-footer')).toContainText('Privacy'); // the app has the footer too
  await patient.getByTestId('locate').click();
  await expect(patient.getByText('Showing the doctors nearest to you.')).toBeVisible();
  await expect(patient.getByTestId('maps-link')).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=doctor%20near%20\d/);
  await expect(patient.getByTestId('maps-link')).toHaveAttribute('target', '_blank');
  expect(await ldTypes(patient)).toEqual(expect.arrayContaining(['SearchResultsPage', 'BreadcrumbList', 'MedicalOrganization']));

  // ── Doctor confirms and prescribes ────────────────────────────────────
  await doctor.goto('/doctor');
  await expect(doctor.getByTestId('bell-count')).toBeVisible({ timeout: 20_000 });
  await expect(doctor.getByRole('tab', { name: /Today/ })).toHaveAttribute('aria-selected', 'true'); // the queue opens first
  await doctor.getByRole('tab', { name: /requests/i }).click();
  await expect(doctor.getByTestId('token').first()).toHaveText(/^Token \d+$/); // daily token number
  await doctor.getByTestId('confirm-appt').first().click();
  await doctor.getByRole('tab', { name: /Confirmed/ }).click();
  await doctor.getByTestId('appt').first().getByRole('link').click();
  await doctor.getByTestId('rx-name').first().fill('Cetirizine');
  await doctor.getByRole('button', { name: 'Add medicine' }).click();
  await doctor.getByTestId('rx-name').nth(1).fill('Calamine lotion');
  await doctor.screenshot({ path: shots('03-doctor-rx'), fullPage: true });
  await doctor.getByTestId('rx-send').click();
  await expect(doctor.getByText('It reached 1 medical shops')).toBeVisible();

  // ── Video visit link appears once confirmed; patient and doctor can message ──
  await patient.goto('/patient/appointments');
  await patient.getByRole('tab', { name: 'Past' }).click(); // sending the prescription completed the visit
  await patient.getByTestId('appt').first().getByRole('link').first().click();
  await expect(patient.getByTestId('video-join')).toHaveAttribute('href', /^https:\/\/meet\.jit\.si\/MediMirror-/);
  await patient.getByTestId('chat-input').fill('Should I avoid soap on the patch?');
  await patient.getByTestId('chat-send').click();
  await expect(patient.getByTestId('chat')).toContainText('Should I avoid soap');
  await doctor.reload();
  await expect(doctor.getByTestId('chat')).toContainText('Should I avoid soap');
  await patient.getByTestId('star-5').click();
  await patient.getByTestId('review-send').click();
  await expect(patient.getByTestId('review-done')).toBeVisible();

  // ── Shop sees medicines only, ticks stock, quotes ─────────────────────
  await shop.goto('/shop');
  const req = shop.getByTestId('shop-request').first();
  await expect(req).toContainText('Cetirizine');
  await expect(req).not.toContainText('Itchy red patch'); // never the reason or diagnosis
  for (const box of await req.getByTestId('stock').all()) await box.check();
  await req.getByTestId('price').fill('145');
  await shop.screenshot({ path: shots('04-shop-request'), fullPage: true });
  await req.getByTestId('reply').click();
  await expect(shop.getByText('Reply sent')).toBeVisible();

  // ── Patient chooses home delivery ─────────────────────────────────────
  await patient.goto('/patient/prescriptions');
  await patient.getByTestId('rx').first().click();
  const offer = patient.getByTestId('offer').first();
  await expect(offer).toContainText('Mahesh Medical Hall');
  await expect(offer).toContainText('Has all 2 medicines');
  await patient.screenshot({ path: shots('05-patient-offers'), fullPage: true });
  await offer.getByTestId('choose-delivery').click();
  await offer.getByTestId('confirm-order').click();
  await expect(patient).toHaveURL(/\/patient\/orders\//);
  const deliveryCode = (await patient.getByTestId('code').textContent())!.trim();
  expect(deliveryCode).toMatch(/^\d{4}$/);

  // ── Shop packs; partner accepts and collects with the pickup code ─────
  await shop.goto('/shop/orders');
  await shop.getByTestId('mark-ready').click();
  await expect(shop.getByText('Waiting for a delivery partner')).toBeVisible();

  await partner.goto('/partner');
  await partner.getByTestId('duty').click(); // partners start on duty: go off…
  await expect(partner.getByText('Turn on duty to see delivery jobs near you.')).toBeVisible();
  await partner.getByTestId('duty').click(); // …and back on
  const job = partner.getByTestId('open-job').first();
  await expect(job).toContainText('Mahesh Medical Hall');
  await expect(job).not.toContainText('Cetirizine'); // partners never see medicines
  await partner.screenshot({ path: shots('06-partner-job'), fullPage: true });
  await job.getByTestId('accept').click();
  const active = partner.getByTestId('active-job');
  await expect(active).toContainText('Sunita, Sunita Devi, ward 4');
  const pickupCode = (await active.getByTestId('code').textContent())!.trim();

  await shop.reload();
  await shop.getByTestId('handover-code').fill('0000' === pickupCode ? '1111' : '0000');
  await shop.getByTestId('handover').click();
  await expect(shop.locator('[role=alert]')).toBeVisible(); // a wrong code is refused
  await shop.getByTestId('handover-code').fill(pickupCode);
  await shop.getByTestId('handover').click();
  await expect(shop.getByTestId('shop-order').first()).toContainText('On the way');

  // ── Partner delivers with the patient's code and gets paid ────────────
  await partner.reload();
  await partner.getByTestId('deliver-code').fill(deliveryCode);
  await partner.getByTestId('deliver').click();
  await expect(partner.getByText(/added to your earnings/)).toBeVisible();
  await partner.goto('/partner/earnings');
  await expect(partner.getByTestId('earnings')).not.toContainText('Today₹0');
  await partner.screenshot({ path: shots('07-partner-earnings'), fullPage: true });

  // ── Patient sees it received and was notified at every step ───────────
  await patient.reload();
  await expect(patient.getByText('Received')).toBeVisible();
  await patient.goto('/notifications');
  await expect(patient.getByTestId('notice').filter({ hasText: 'Medicines delivered by Ravi Kumar' })).toBeVisible();
  await expect(patient.getByTestId('notice').filter({ hasText: 'confirmed your appointment' })).toBeVisible();
  await patient.screenshot({ path: shots('08-patient-notifications'), fullPage: true });
});

test('portals require login and keep each role in its own portal', async ({ page }) => {
  await page.goto('/shop');
  await expect(page).toHaveURL(/\/login\?next=%2Fshop/);
  await page.goto('/signup?role=patient');
  await page.getByTestId('next').click();
  await page.getByTestId('next').click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible(); // each step is checked
  await page.getByTestId('email').fill(`role${Date.now()}@e2e.test`);
  await page.getByTestId('next').click();
  await expect(page.getByText('Enter a valid 10-digit mobile number.')).toBeVisible();
  await page.getByTestId('phone').fill(`98${Date.now().toString().slice(-8)}`);
  await page.getByTestId('next').click();
  await page.getByTestId('name').fill('Role Tester');
  await page.getByTestId('password').fill(PW);
  await page.getByTestId('abha').fill('12345');
  await page.getByTestId('next').click();
  await expect(page.getByText('An ABHA number has 14 digits.')).toBeVisible();
  await page.getByTestId('abha').fill('12345678901234');
  await expect(page.getByTestId('abha')).toHaveValue('12-3456-7890-1234');
  await page.getByTestId('next').click();
  await page.getByTestId('signup-submit').click();
  await expect(page.getByText('Please tick the box to agree')).toBeVisible(); // DPDP consent is required
  await page.getByTestId('consent').check();
  await page.getByTestId('signup-submit').click();
  await expect(page).toHaveURL(/\/patient$/);
  await page.goto('/doctor');
  await expect(page).toHaveURL(/\/patient$/);
});

test('log in with email or mobile and password (no codes), reset a forgotten password', async ({ browser }) => {
  const mobile = `95${Date.now().toString().slice(-8)}`;
  const first = await phone(browser, [0, 0]);
  await signup(first, 'patient', 'Login Tester', mobile);
  await expect(first).toHaveURL(/\/patient$/);

  const other = await phone(browser, [0, 0]);
  await other.goto('/login');
  await expect(other.getByTestId('tab-login')).toHaveAttribute('aria-current', 'page');
  await expect(other.getByTestId('method-otp')).toHaveCount(0); // no "code by SMS" log-in any more
  await other.screenshot({ path: shots('00-login') });
  await other.getByTestId('login-id').fill(mail(mobile).toUpperCase()); // email, any case
  await other.getByTestId('password').fill(PW);
  await other.getByTestId('login-submit').click();
  await expect(other).toHaveURL(/\/patient$/);
  await other.context().clearCookies();

  await other.goto('/login');
  await other.getByTestId('forgot').click();
  await other.getByTestId('login-id').fill(mail(mobile));
  await enterCode(other);
  await other.getByTestId('new-password').fill('brand-new-pass-77');
  await other.getByTestId('login-submit').click();
  await expect(other).toHaveURL(/\/patient$/);
  await other.context().clearCookies();

  await other.goto('/login');
  await other.getByTestId('login-id').fill(mobile); // the mobile number works too
  await other.getByTestId('password').fill(PW);
  await other.getByTestId('login-submit').click();
  await expect(other.getByText('Wrong email, mobile number or password.')).toBeVisible(); // the old password no longer works
  await other.getByTestId('password').fill('brand-new-pass-77');
  await other.getByTestId('login-submit').click();
  await expect(other).toHaveURL(/\/patient$/);
});

test('portal works in Hindi and Urdu (RTL)', async ({ page }) => {
  await page.goto('/login?lang=hi');
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Log in to MediMirror');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/[ऀ-ॿ]/); // Devanagari
  await page.goto('/login?lang=ur');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('role pages and directory are indexable in every language', async ({ page }) => {
  for (const path of ['/for/patients', '/for/doctors', '/for/shops', '/for/partners', '/hi/for/partners', '/raj/for/shops', '/doctors']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('link[hreflang="pa"]')).toHaveCount(1);
  }
  await page.goto('/for/partners');
  await page.getByTestId('role-cta').click();
  await expect(page.getByTestId('role-partner')).toHaveAttribute('aria-checked', 'true');
});

test('narration: English voice only, off until pressed, then reads every page until stopped', async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as any).__said = said;
    const fake = {
      speak(u: SpeechSynthesisUtterance) { said.push(u.text); setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 50); },
      cancel() {},
      getVoices: () => [{ lang: 'en-IN', name: 'Test', default: true, localService: true, voiceURI: 'test' }],
      addEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    (window as any).SpeechSynthesisUtterance = class { text: string; lang = ''; voice = null; rate = 1; onend: any; onerror: any; constructor(t: string) { this.text = t; } };
  });
  const listen = page.locator('[data-testid="listen"]:visible').first();
  for (const path of ['/', '/login', '/doctors']) {
    await page.goto(path);
    await expect(listen).toBeVisible(); // on phones too, without opening a menu
    await expect(listen).toHaveAttribute('aria-pressed', 'false'); // never starts by itself
  }
  expect(await page.evaluate(() => (window as any).__said.length)).toBe(0);
  await page.goto('/hi/for/patients');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-testid="listen"]:visible')).toHaveCount(0); // English voice only

  await page.goto('/how-it-works');
  const y = await page.evaluate(() => window.scrollY);
  await listen.click();
  await expect(listen).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => (window as any).__said.length)).toBeGreaterThan(2);
  expect(await page.evaluate(() => window.scrollY)).toBe(y); // reading does not scroll the page
  // next page is read too while Listen is on (phones: footer sections are folded, the tab bar has Help → /support)
  await page.locator('a[href="/faq"]:visible, a[href="/support"]:visible').first().click();
  await page.waitForURL(/\/(faq|support)$/);
  await expect(listen).toHaveAttribute('aria-pressed', 'true');
  const h1 = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await expect.poll(() => page.evaluate(() => (window as any).__said.join(' '))).toContain(h1);
  await listen.click();
  await expect(listen).toHaveAttribute('aria-pressed', 'false');
});

test('Sahayak answers in the page language and greets after a language change', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('sahayak-open').click();
  await expect(page.getByTestId('sahayak')).toBeVisible();
  await page.getByTestId('sahayak-chip').first().click(); // "How do I book a doctor?"
  await expect(page.getByTestId('sahayak-answer').last()).toContainText('Find a doctor'); // help topic (no AI key in tests)
  await page.getByTestId('sahayak-input').fill('my father cannot breathe');
  await page.getByTestId('sahayak-send').click();
  await expect(page.getByTestId('call-108').last()).toHaveAttribute('href', 'tel:108');
  await page.getByTestId('sahayak-close').click();
  await page.goto('/hi');
  await expect(page.getByTestId('sahayak-greet')).toContainText('हिन्दी');
  await page.getByTestId('sahayak-open').click();
  await expect(page.getByTestId('sahayak')).toContainText('सहायक');
});

test('Sahayak shows skin knowledge cards with a drawing, in Hindi, without overflowing the phone', async ({ page }, info) => {
  await page.goto('/hi');
  await page.getByTestId('sahayak-open').click();
  await page.getByTestId('sahayak-input').fill('मेरे हाथ पर दाद हो गया है');
  await page.getByTestId('sahayak-send').click();
  const card = page.getByTestId('sahayak-condition').first();
  await expect(card).toContainText('दाद');
  await expect(card.locator('svg[role="img"]')).toBeVisible();
  await card.getByTestId('condition-more').click();
  await expect(card).toContainText('Roxburgh');
  await expect(card.getByRole('link')).toHaveAttribute('href', '/patient?skin=1');
  const sheet = await page.getByTestId('sahayak').boundingBox();
  const box = await card.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(sheet!.x + sheet!.width + 1);
  await page.screenshot({ path: test.info().outputPath(`sahayak-card-${info.project.name}.png`) });
  // An emergency entry also brings the 108 card
  await page.getByTestId('sahayak-input').fill('new medicine ke baad skin peeling with fever and mouth sores');
  await page.getByTestId('sahayak-send').click();
  await expect(page.getByTestId('call-108').last()).toBeVisible();
});

test('legal pages, emergency help and structured data', async ({ page }) => {
  for (const path of ['/privacy', '/terms', '/grievance']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.goto('/');
  expect(await ldTypes(page)).toEqual(expect.arrayContaining(['Organization', 'MedicalOrganization', 'WebSite', 'WebPage', 'FAQPage']));
  await page.goto('/conditions/mel');
  expect(await ldTypes(page)).toEqual(expect.arrayContaining(['MedicalWebPage', 'BreadcrumbList', 'Organization']));
  await page.locator('[data-testid="sos"]:visible').first().click();
  await expect(page.getByTestId('call-108').first()).toBeVisible();
});

test('admin verifies a new doctor from the admin portal', async ({ browser }) => {
  const stamp = Date.now().toString().slice(-8);
  const adminPhone = `97${stamp}`;
  execFileSync(python, ['-m', 'app.cli', 'create-admin', adminPhone, 'E2E Admin'], { cwd: apiDir, env: { ...process.env, ...E2E_ENV, MM_ADMIN_PASSWORD: 'admin-e2e-pass-1' } });
  const doc = await phone(browser, [0.02, 0.02]);
  await signup(doc, 'doctor', 'Dr. Admin Check', `96${stamp}`, async (p) => {
    await p.getByTestId('reg').fill('RJ-E2E-55');
    await p.getByTestId('facility').fill('CHC Test');
  });
  await expect(doc.getByTestId('unverified')).toBeVisible();
  const admin = await phone(browser, [0, 0]);
  await admin.goto('/login');
  await admin.getByTestId('login-id').fill(adminPhone);
  await admin.getByTestId('password').fill('admin-e2e-pass-1');
  await admin.getByTestId('login-submit').click();
  await expect(admin).toHaveURL(/\/admin$/);
  await expect(admin.getByTestId('admin-stats')).toBeVisible();
  const card = admin.getByTestId('applicant').filter({ hasText: 'Dr. Admin Check' });
  await expect(card.getByTestId('detail-registration_no')).toHaveText('RJ-E2E-55');
  await admin.screenshot({ path: shots('09-admin'), fullPage: true });
  await card.getByTestId('approve').click();
  await expect(card).toHaveCount(0);
  await doc.reload();
  await expect(doc.getByTestId('unverified')).toHaveCount(0);
});

test('portal shell: sidebar, health records, help desk round trip with the admin', async ({ browser }, info) => {
  const stamp = Date.now().toString().slice(-8);
  const pat = await phone(browser, [0, 0], info.project.name === 'mobile' ? { width: 412, height: 860 } : undefined);
  await signup(pat, 'patient', 'Help Seeker', `93${stamp}`);
  await expect(pat).toHaveURL(/\/patient$/);
  if (info.project.name === 'desktop') {
    await expect(pat.getByTestId('sidebar')).toBeVisible();
    await expect(pat.getByTestId('role-badge')).toHaveText('Patient');
    await pat.getByTestId('side-toggle').click(); // collapse, remembered
    await pat.reload();
    await expect(pat.getByTestId('user-card')).not.toContainText('Help Seeker');
    await pat.getByTestId('side-toggle').click();
    await pat.getByTestId('side-patient-records').click();
  } else {
    await pat.getByTestId('tab-menu').click();
    await expect(pat.getByTestId('menu-drawer')).toBeVisible();
    await pat.getByTestId('menu-drawer').getByTestId('side-patient-records').click();
  }
  await expect(pat).toHaveURL(/\/patient\/records$/);
  await expect(pat.getByText('No saved skin checks yet.')).toBeVisible();
  await pat.screenshot({ path: shots(`10-portal-${info.project.name}`) });

  await pat.goto('/help');
  await expect(pat.getByTestId('sp-name')).toHaveValue('Help Seeker'); // filled in from the account
  await pat.getByTestId('sp-message').fill('How do I change the language of SMS messages?');
  await pat.getByTestId('sp-send').click();
  await expect(pat.getByTestId('support-done')).toBeVisible();
  await expect(pat.getByTestId('my-ticket')).toHaveCount(1);

  const adminPhone = `92${stamp}`;
  execFileSync(python, ['-m', 'app.cli', 'create-admin', adminPhone, 'Desk Admin'], { cwd: apiDir, env: { ...process.env, ...E2E_ENV, MM_ADMIN_PASSWORD: 'admin-e2e-pass-1' } });
  const admin = await phone(browser, [0, 0]);
  await admin.goto('/login');
  await admin.getByTestId('login-id').fill(adminPhone);
  await admin.getByTestId('password').fill('admin-e2e-pass-1');
  await admin.getByTestId('login-submit').click();
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto('/admin/support');
  const ticket = admin.getByTestId('ticket').filter({ hasText: 'change the language of SMS' });
  await ticket.getByTestId('ticket-reply-input').fill('Open Profile and choose your language. Messages follow it.');
  await ticket.getByTestId('ticket-send').click();
  await expect(ticket).toHaveCount(0); // moved out of "Open"

  await pat.reload();
  await expect(pat.getByTestId('ticket-reply')).toContainText('Open Profile and choose your language');
  await pat.goto('/notifications');
  await expect(pat.getByTestId('notice').filter({ hasText: 'replied to your question' })).toBeVisible();
  if (info.project.name === 'desktop') await pat.getByTestId('logout').click();
  else {
    await pat.getByTestId('tab-menu').click();
    await pat.getByTestId('logout-mobile').click();
  }
  await expect(pat).toHaveURL(/\/login/);
  await pat.goto('/app');
  await expect(pat).toHaveURL(/\/login\?next=%2Fapp/); // the skin check needs login too
});

test('narrator reads the page block by block and highlights what it is reading', async ({ page }) => {
  // A stand-in for the phone's text-to-speech: records what would be said and "finishes" each part quickly.
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as any).__said = said;
    const fake = {
      speak(u: SpeechSynthesisUtterance) {
        said.push(u.text);
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 250);
      },
      cancel() {},
      getVoices: () => [{ lang: 'en-IN', name: 'Test', default: true, localService: true, voiceURI: 'test' }],
      addEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    (window as any).SpeechSynthesisUtterance = class { text: string; lang = ''; voice = null; rate = 1; onend: any; onerror: any; constructor(t: string) { this.text = t; } };
  });
  await page.goto('/how-it-works');
  await page.locator('[data-testid="listen"]:visible').first().click();
  await expect(page.locator('main .mm-reading')).toHaveCount(1); // one block at a time is highlighted
  const h1 = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await expect.poll(() => page.evaluate(() => (window as any).__said.join(' '))).toContain(h1.split('\n')[0]);
  await expect.poll(() => page.evaluate(() => (window as any).__said.length), { timeout: 10_000 }).toBeGreaterThan(3);
  const navRead = await page.evaluate(() => (window as any).__said.some((s: string) => s.includes('Skip to main content')));
  expect(navRead).toBe(false); // navigation is not read
});

test('phone: app-style tabs at the bottom of the website', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the tabs are for phones; desktop has the header menu');
  await page.goto('/');
  const tabs = page.getByTestId('site-tabs');
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole('link')).toHaveText(['Home', 'Find a doctor', 'Skin check', 'Help', 'Log in']);
  await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: 'e2e/screenshots/care-11-site-tabs.png' });
  await tabs.getByRole('link', { name: 'Find a doctor' }).click();
  await page.waitForURL('**/doctors');
  await expect(tabs.getByRole('link', { name: 'Find a doctor' })).toHaveAttribute('aria-current', 'page');
  await tabs.getByRole('link', { name: 'Skin check' }).click();
  await page.waitForURL(/\/login\?next=/); // the skin check needs a login
});

test('structured data on every public page, the FAQ and the signed-in pages; logo files', async ({ page, request }) => {
  // Every page in the sitemap (English): the organisation, the website and the page's own type
  const xml = await (await request.get('/sitemap.xml')).text();
  const paths = [...new Set([...xml.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1] || '/'))]
    .filter((p) => !/^\/(hi|raj|bho|mr|pa|gu|bn|as|or|ta|te|kn|ml|ur)(\/|$)/.test(p));
  expect(paths.length).toBeGreaterThan(15);
  for (const path of paths) {
    const res = await page.goto(path);
    // the sitemap is built once; a doctor listed then may not exist in this test run's fresh database
    if (res?.status() === 404 && path.startsWith('/doctors/')) continue;
    const types = await ldTypes(page);
    expect(types, path).toEqual(expect.arrayContaining(['Organization', 'MedicalOrganization', 'WebSite']));
    expect(types.some((x) => /Page$|^Service$|^Physician$|^HowTo$/.test(x)), `${path}: ${types}`).toBe(true);
  }

  // FAQ: every category, and every question in FAQPage data
  await page.goto('/faq');
  for (const cat of ['General', 'Doctors and booking', 'Medicines and delivery', 'Skin check', 'For doctors', 'For medical shops', 'For delivery partners'])
    await expect(page.getByRole('heading', { name: cat })).toBeVisible();
  const faq = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((x) => JSON.parse(x)).flatMap((d) => d['@graph'] ?? [d]).find((n: any) => n['@type'] === 'FAQPage');
  expect(faq.mainEntity.length).toBe(33);
  expect(faq.mainEntity.every((q: any) => q['@type'] === 'Question' && q.acceptedAnswer?.text?.length > 20)).toBe(true);

  // Log-in page and a signed-in page describe themselves too (nothing personal)
  await page.goto('/login');
  // written in the browser after the page starts (it needs the site address), so wait for it
  await expect.poll(() => ldTypes(page)).toEqual(expect.arrayContaining(['WebPage', 'BreadcrumbList', 'MedicalOrganization']));

  // Logo files (WebP) and the share picture
  for (const f of ['mark-64', 'mark-192', 'mark-512', 'glyph-512', 'logo-horizontal', 'logo-stacked', 'logo-badge-dark', 'og-image']) {
    const r = await request.get(`/brand/${f}.webp`);
    expect(r.status(), f).toBe(200);
    expect(r.headers()['content-type']).toContain('image/webp');
  }
  await page.goto('/');
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute('content', /\/brand\/og-image\.webp$/);
});

test('home hero slides, footer sections open on tap on a phone, footer in the app', async ({ page }, info) => {
  await page.goto('/');
  const slider = page.getByTestId('hero-slider');
  await expect(slider).toBeVisible();
  await expect(page.getByTestId('slide-dot').first()).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('slide-dot')).toHaveCount(4); // consult, medicines, skin check, Sahayak
  await expect(page.getByTestId('slide-medicines')).toContainText('3 of 3 medicines in stock'); // real words, no placeholder bars
  await expect(page.getByTestId('hero-banners').getByRole('listitem')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); // nothing pokes out sideways
  await page.getByTestId('slide-next').scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  await page.getByTestId('slide-next').click();
  await expect(page.getByTestId('slide-dot').nth(1)).toHaveAttribute('aria-current', 'true');
  expect(await page.evaluate(() => scrollY)).toBe(y); // the slider never scrolls the page
  // moves by itself when left alone (pause button state: playing)
  await page.mouse.move(0, 0);
  await page.getByTestId('slide-prev').blur();
  await expect(page.getByTestId('slide-dot').nth(2)).toHaveAttribute('aria-current', 'true', { timeout: 9000 });
  await page.screenshot({ path: shots(`12-hero-${info.project.name}`) });

  const footer = page.getByTestId('site-footer');
  await footer.scrollIntoViewIfNeeded();
  if (info.project.name === 'mobile') {
    const section = page.getByTestId('footer-section');
    const link = section.getByRole('link').first();
    await expect(link).toBeHidden(); // closed until tapped
    await section.locator('summary').click();
    await expect(link).toBeVisible();
  } else {
    await expect(footer.getByRole('link', { name: 'Consult a doctor' }).last()).toBeVisible(); // open columns
  }
  await expect(footer.getByTestId('footer-108')).toHaveAttribute('href', 'tel:108');
  await footer.screenshot({ path: shots(`13-footer-${info.project.name}`) });

});

test('Novu is off unless configured: no bridge, no extra bell', async ({ request }) => {
  expect((await request.get('/api/novu')).status()).toBe(404);
  expect((await request.post('/api/novu', { data: {} })).status()).toBe(404);
});

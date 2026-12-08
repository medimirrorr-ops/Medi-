# MediMirror v5: plan for approval

Status: **approved on 8 Dec 2026, with the changes below.** Phases A–J are built and tested; what was left out, and why, is in section 7.

## 0. Decisions from the user (8 Dec 2026)
- **Everything free for now.** No paid SMS, no paid GPU.
- **Model:**
  - trained on this machine (CPU) on all 10,015 HAM10000 images, with the training code kept in `ml/`;
  - the API serves the trained model: `POST /v1/predict` returns the outcome **and the Grad-CAM image**;
  - the logged-in app sends the photo to the API, with consent for each scan; it never stores the photo unless the patient saves the scan;
  - the on-device model stays as the offline fallback.
- **Login methods:** phone + password, phone + OTP, and **Google Sign-In**. After a Google sign-in, the user picks a role and fills in the extra details before using the app.
  - OTP is free: in development the code is printed in the API log; in production it can be sent by email over SMTP (for example a Gmail app password). SMS (MSG91) stays a later, paid option.
  - Google Sign-In is free. It needs a Google Cloud OAuth client ID in `.env`; the button is hidden until one is set.
- **Messages:** the "preview model" warning moves to the bottom of the page, and Emergency opens from the bottom as a sheet (our guess; the user did not object).
- **Webhooks:** not built. No use case was confirmed.

## 1. What the user asked for (8 Dec 2026)
- **Website first, then the app.** The UI/UX must be complete and structured, using eSanjeevani's structure but MediMirror's own colours.
- **Login and registration** pages done properly, with a structured registration for each role.
- **No "Open app" button** on the website. Instead, a service worker plus a bottom pop-up to install the app.
- **Login required** before the app can be used. Each role gets its own panel (doctor, patient, shop, partner, admin) with a proper sidebar.
- **Every page:** working links, schema, sitemap entries and audio. Language buttons and fonts must be polished.
- **Skin check:** the camera must open, the Grad-CAM image must appear, the output must match the photo, there must be no misleading "negative", and sections that do not apply must be hidden.
- **Bookings and data** are saved properly in the database.
- **eSanjeevani features:** include everything relevant to MediMirror. Settings managed through `.env`.
- **Testing:** test everything at the end, fix security issues, and stay within the law.
- **Process:** brainstorm first, then wait for approval.

## 2. What eSanjeevani has (checked on 7 Dec 2026 in a real browser)
**Header**
- Two tiers. The top bar has the logo, the Ministry mark, `A+` text size, the language menu (14 languages), and **Patient** and **CHO/Doctor** login buttons.
- A green nav bar holds Home, About Us, OPD Timings, Gallery, FAQs and Support.
- A scrolling notice bar sits below the header (the ABHA reminder, in English and Hindi).

**Home page**
- Hero.
- Tabs: "Patient to Doctor" / "Assisted Telemedicine", each with step cards: Sign up → Select OPD → …
- "Our Doctors" carousel (name, degree, district, patients served).
- Trust badges: Cloud based, EHR guidelines, ABDM compliant, Encryption.
- "Standards & Guidelines" downloads: EHR 2016, Telemedicine Guidelines 2020, privacy policy.
- **Live counters:** patients served (total and today), providers, spokes, hubs, specialities.
- Feature cards: ABDM, SNOMED CT, EHR, Telemedicine Practice Guidelines.
- App download with a QR code and Google Play.
- Partner logos footer.

**Patient login and registration**
- One card with **Login | Register as New User** tabs.
- Registration first asks "Proceed with ABHA? Yes/No", then uses a phone OTP.
- The app download block sits under the card.
- A photo collage fills the right-hand side.

**Weak points not to copy:** cramped, dated design; a notice repeated six times; Twitter embeds; a reCAPTCHA badge over the content; heavy photos.

## 3. Problems found in MediMirror today (root causes checked in code)
| # | Problem | Cause |
|---|---|---|
| 1 | Desktop header is cramped: "How it works", "Find a skin doctor" and "Log in" wrap onto 2–3 lines | 9 nav links, Emergency, Listen, voice, language, Log in and Open app all sit in one row (`components/marketing/Chrome.tsx`) |
| 2 | On mobile the Emergency pop-up is cut off on the left | it is anchored to the button as a dropdown, and the button sits near the left edge |
| 3 | Camera does not open | `getUserMedia` works only on HTTPS or localhost. Opening the site from a phone at `http://192.168.x.x:3000` makes the camera "unavailable", and the only fallback is a file picker, which does not offer the native camera (`capture` is not set) (`components/Camera.tsx`) |
| 4 | Grad-CAM image "not coming" | It is produced (the sanity check passed), but it is **hidden by default** (`opacity-0`), behind a small toggle on the photo (`app/app/result/[id]/page.tsx`). It is also skipped when the photo fails the quality check. |
| 5 | Skin check works without login, and results stay only on the phone | it was built as a guest/offline tool |
| 6 | "Open app" button on the website | `appHref` links in the header and footer |
| 7 | No OTP or "forgot password" | login is phone + password only |
| 8 | Model accuracy below the target | Was 72.2% balanced accuracy. After the CPU fine-tune `cpu3` (now served): 74.8% balanced accuracy, 84.0% accuracy on the held-out test. A CPU run will not reach 90%. |
| 9 | Docker images never built | the Docker daemon was off on this machine |
| 10 | Translations are machine-made | no native-speaker review yet |

## 4. Phases

### Phase A: Design system and website shell
- **Design tokens.** Keep MediMirror's teal, cream, ink and sun colours. Define one type scale, spacing, radius and shadow scale. Use Noto Sans for each Indic script and check that every language renders without clipping. Add an `A- A A+` text-size control that is remembered per device.
- **Header (eSanjeevani pattern, cleaner).**
  - Utility bar: Emergency, Listen, text size, language, **Login / Register**.
  - Main nav, up to 6 items: Home, How it works, Find a doctor, Skin health (conditions + ABCDE), FAQs, Support.
  - Mobile: compact top bar with a full-screen menu drawer.
  - No "Open app" button.
- **Emergency** becomes a bottom sheet on mobile and a centred dialog on desktop, so nothing is cut off.
- **Optional notice bar** (single, not repeated), for announcements set by the admin.
- **Footer:** 4 columns (Services, For professionals, Help, Legal), language links, grievance officer, the "not a diagnosis" line.

### Phase B: Website pages
- **Home:**
  - hero;
  - service tabs: Consult a doctor / Skin check / Medicines at home;
  - step cards: Register → Book → Consult (video or in person) → e-Prescription → Medicine from a nearby shop → Delivery;
  - **live counters from the API, real numbers only**: verified doctors, shops, partners, consultations, deliveries;
  - verified doctors carousel, with real ratings only;
  - trust badges: DPDP, Telemedicine Guidelines 2020, encryption, data in India;
  - "Standards & Guidelines" with links to the official PDFs.
- **New pages:** About, How it works, FAQs (FAQPage schema), Support/Contact with a form that creates a ticket in the database, Doctor timings (like OPD timings), and Testimonials made only from real reviews.
- **Existing pages restyled:** conditions, ABCDE, /for/* role pages, doctor directory, legal pages.
- **SEO:**
  - JSON-LD per page type: MedicalWebPage, FAQPage, AboutPage, ContactPage, BreadcrumbList, Physician.
  - Sitemap covers every public page × 15 languages, with hreflang.
  - Portals stay noindex.

### Phase C: Login and registration
- **Shared layout:** one card with **Login | Register** tabs; on the right, a short "why MediMirror" panel; nothing else.
- **Login options:**
  - phone + OTP;
  - phone + password;
  - "Forgot password" by OTP.
- **OTP behind a provider setting in `.env`:**
  - `SMS_PROVIDER=console` in development prints the OTP to the API log;
  - `msg91` in production, which needs a DLT-registered sender;
  - OTPs are hashed, expire after 5 minutes, allow 3 attempts and are rate-limited.
- **Registration wizard:** first choose a role, then step-by-step fields with validation and progress.
  - **Patient:** name, phone + OTP, age/sex, village/pincode/location, optional ABHA number (validated format; real ABDM linking later), consent.
  - **Doctor:** adds NMC/state council registration number, council, qualification, specialty, clinic address, timings, languages, and an upload of the registration certificate (encrypted).
  - **Shop:** shop name, drug licence numbers (20/21), GSTIN optional, timings, licence upload.
  - **Partner:** vehicle, ID-proof last 4 digits, service area, ID upload.
- **After registration,** professionals see "Waiting for verification" with a status timeline until an admin approves them.

### Phase D: Portals (logged-in app)
- **Login is required for everything under `/app`** (skin check included) and for all portals. Public pages stay open.
- **One app shell for every role:**
  - left sidebar on desktop: grouped, with icons, the active state, collapsible, the user card and role badge at the bottom;
  - bottom tab bar on mobile, with up to 5 items;
  - breadcrumbs, page titles and empty states everywhere.
- **Patient:** Home, Skin check, Appointments, Prescriptions, Medicines/Orders, Health records (scans, visits, Rx in one timeline), Profile.
- **Doctor:**
  - Today, with a **queue and token numbers** like eSanjeevani's waiting room;
  - Appointments; Patients (with history); Write Rx; Availability/timings; Ratings; Profile.
- **Shop:** Requests, Orders, Stock list (optional), Profile.
- **Partner:** Jobs, Active delivery, Earnings, Profile.
- **Admin:** Verification, Users, Support tickets, Notices, Audit log, Stats.

### Phase E: Skin check
- **Camera:**
  - clear permission states (asking / blocked, with how to allow it / no camera);
  - a "Take photo" button that opens the **native phone camera** (`<input capture="environment">`) when live video is not possible;
  - an HTTPS dev script (`next dev --experimental-https`) so it can be tested from a phone on the same Wi-Fi.
- **Result page:**
  - photo and **Grad-CAM shown side by side by default**, with a slider to compare and a one-line explanation ("where the model looked; not a diagnosis");
  - if the photo fails the quality check, the page says why and asks for a retake; it does not show an empty heatmap section.
- **Not-skin check:** if the photo does not look like a close-up of skin, ask for a retake instead of giving an answer.
- **No false reassurance:** outcomes stay "see a doctor soon / see a doctor / keep watching / retake". Never "negative" or "safe". Melanoma and BCC risk is never lowered. Sections with nothing to show are hidden.
- **Saved to the patient's account:**
  - each scan is stored, encrypted, with the patient's consent (the "keep on this phone only" option stays);
  - it can be attached to a booking;
  - the doctor sees it in the patient's history.

### Phase F: PWA (app install): detailed plan
1. **Manifest:** name, short_name, `id`, `start_url=/login?source=pwa`, `scope=/`, `display=standalone`, theme and background colours from the design tokens, maskable icons (192, 512), shortcuts (Skin check, Appointments, Prescriptions), screenshots for the richer Android install sheet.
2. **Service worker (`public/sw.js`, versioned):**
   - precache the app shell (offline page, icons, fonts, model files);
   - pages use network-first with an offline fallback;
   - static assets use stale-while-revalidate;
   - `/api/*` is **never cached** (private data).
   - Old caches are deleted when a new version activates.
3. **Update flow:** a new SW waits. A bottom toast says "New version available – Update"; pressing it sends `SKIP_WAITING` and reloads once.
4. **Install pop-up (bottom sheet), no header button:**
   - Chrome/Edge/Android: capture `beforeinstallprompt` and show the sheet after the user has engaged (a second page view or 30 s), never on the first paint.
   - iPhone/iPad Safari: show the "Share → Add to Home Screen" steps.
   - Hidden when already installed (`display-mode: standalone`) and for 14 days after "Not now".
   - Wording in 15 languages; it can be read aloud.
5. **Inside the installed app:** opens at login or the dashboard; no marketing header; bottom tab bar; Emergency always reachable.
6. **Tests:** Playwright checks that the manifest is valid, the SW registers and serves the offline page, the install sheet appears after `beforeinstallprompt` and stays away after "Not now", and the update toast appears.

### Phase F (summary)
- Remove every "Open app" button.
- **Bottom install pop-up** after the user has engaged:
  - Android/Chrome/Edge: `beforeinstallprompt`;
  - iPhone: "Share → Add to Home Screen" steps;
  - once dismissed, it is not shown again for 14 days;
  - never shown when already installed.
- **Service worker:**
  - caches the app shell and the model for offline use;
  - shows an offline page;
  - shows a "New version available – Update" toast at the bottom.
  - Optional web push for appointment, Rx and order updates, with VAPID keys in `.env`.
- **App icons** (maskable 192/512) and splash screens; the manifest's `start_url` opens the login page or the dashboard.

### Phase G: Backend, database and integrations
- **Schema review:**
  - new tables: `otp_codes`, `support_tickets`, `notices`, `scans` (encrypted, owned by the patient), `documents` (verification uploads), `queue tokens` on appointments;
  - indexes and constraints;
  - an Alembic migration for each change.
- **Booking:** no double booking (unique slot constraint), token number per doctor per day, reminders, cancel/reschedule rules.
- **Stats endpoint** for the home page counters (cached, real counts).
- **`.env`:** every new provider and secret listed in `.env.example`, with `check-config` checks:
  - SMS/OTP;
  - web push;
  - ABDM sandbox;
  - support email;
  - webhook secret.
- **Webhooks:** to be confirmed with the user (see question 2).

### Phase H: Audio and languages
- **Audio:** audit "Listen" on every page, including new pages and portals. It reads the main content in order, skips navigation, and highlights the sentence being read.
- **Language menu:** native name + English name, grouped, with a search box, and kept the same between the website and the app.
- Sahayak and Emergency labels work in all 15 languages.

### Phase I: Model
- **GPU training run** (Kaggle or Colab, free tier): EfficientNet-B3/B4 at 380–450 px, 5-fold, TTA, threshold tuning for the safety gates.
- **Honest target:**
  - top-1 accuracy around 88–90% on HAM10000 is realistic on GPU;
  - balanced accuracy will stay lower, because the classes are very unbalanced;
  - the safety gates are the release rule, and they come before accuracy.
- **Needs** the user's Kaggle or Colab account.

### Phase J: Testing, security and compliance
- Playwright tests for every page and every role flow, on mobile and desktop; axe accessibility checks; Lighthouse budget (LCP < 2.5 s on 4G, CLS < 0.1).
- Security review: OWASP checklist, OTP abuse, file upload checks, authorisation on every endpoint, secrets.
- Update `docs/COMPLIANCE.md`; build and run the Docker images once Docker is running.

## 5. Order and size
A → B → C → D → E → F → G (built alongside C, D and E, since they need its tables) → H → I (in parallel, needs GPU) → J.
Each phase ends with its tests passing and a short report before the next one starts.

## 6. Questions for the user
1. "जो नीचे वाला मैसेज उसको ऊपर कर दे, ये वाला नीचे कर दे": which two messages? (Our guess: the "preview model" warning moves to the bottom, and the Emergency help opens from the bottom as a sheet.)
2. Webhook: for what? (a) payment updates (Razorpay); (b) WhatsApp/SMS status; (c) sending appointment/Rx events to another system of yours; (d) something else.
3. OTP needs an SMS provider (paid, DLT registration). Is development with OTPs printed in the log fine until then?
4. GPU training: do you have a Kaggle or Google Colab account to run it?

## 7. Status after the build
Every phase ends with its tests passing. Final run:
- **API:** 29 pytest tests pass.
- **Web:** 45 Playwright tests, on a phone (Pixel 7) and a desktop browser: 44 pass, 1 is desktop-only by design. They include an axe accessibility check.
- **Links:** a crawl of the built site (336 pages) finds no broken internal links.
- **Translations and types:** 14 translation files complete (1,056 strings each); typecheck clean.

| Phase | Built | Not built, or changed |
|---|---|---|
| A. Design and shell | Utility bar, 6-item nav, mobile drawer, Emergency as a sheet/dialog, 4-column footer, text size control | Admin notice bar (no `notices` table) |
| B. Website pages | Home with live counters (real numbers only), About, How it works, FAQ, Support form → ticket, JSON-LD, sitemap × 15 languages with hreflang | Testimonials (no real reviews to show yet) |
| C. Login and registration | Password, OTP and Google; forgot password by OTP; role wizard with ABHA format check; "waiting for verification" screen | OTP is sent free by **email** (or printed in the log while developing), not SMS. No certificate uploads: admins check registration numbers against the councils' public registers |
| D. Portals | One shell for all roles (sidebar, mobile tabs, user card); login needed for `/app`; patient health records; doctor Today queue with tokens and Patients page; admin support desk; booking opens the first day that still has free times | Reschedule and reminders; shop stock list |
| E. Skin check | Camera permission states, native camera input, `npm run dev:https`; server analysis with consent for each scan and an on-device fallback; Grad-CAM side by side with a slider; save to the health record | **Not-skin check removed**, see below |
| F. PWA | Manifest with maskable icons and shortcuts; service worker `mm-v5`; offline page; install sheet after engagement; iPhone steps; update toast | Web push; manifest screenshots |
| G. Backend | `otp_codes`, `support_tickets`, queue tokens, stats endpoint, migrations 0001–0003. A cancelled slot can be booked again: partial unique index, migration 0003 | Webhooks (question 2 not answered); ABDM sandbox |
| H. Audio and languages | Narrator reads block by block and highlights the block being read; listen button visible on phones; new strings in all 15 languages | Search box in the language menu |
| I. Model | CPU fine-tune `cpu3` replaced the old model after passing the same held-out test | GPU run (needs a Kaggle/Colab account). Still a **preview**, see below |
| J. Testing and security | See below | Docker images not built (Docker was not running); Lighthouse budget not measured |

**Model `cpu3`, held-out test (same split as before):**

| | Before | `cpu3` |
|---|---|---|
| Balanced accuracy | 72.2% | 74.8% |
| Urgent spots told to see a doctor | 89.0% | 90.7% (gate passes) |
| Melanomas called "low concern" | 10.6% | **8.1% (gate ≤ 5% fails)** |

- On the external ISIC 2018 test (1,511 images), 5.3% of melanomas are called "low concern".
- The app keeps the "preview model" warning until both gates pass.

**Not-skin check.** We measured two detectors and neither was safe enough:
- A skin-colour share rejected real dermatoscope photos: some HAM10000 images score 0.
- The model's own confidence caught 9 of 87 non-skin photos at the setting that never rejects a real lesion.

A detector that turns away real lesions is worse than none, so there is no automatic refusal. The photo quality check and the "retake" outcome stay. Details are in `ml/README.md`.

**Security review (Phase J).** Fixed during the review:
- **Google sign-in never links an existing account by email alone.** An address typed at registration is not proof of ownership.
- **Email codes are tied to the address they were sent to.**
- **Requests for a login or reset code get the same reply** whether or not the number has an account.
- **Images are size-checked from the header before decoding.** This stops decompression bombs. The server analysis accepts only JPEG, PNG or WebP.
- **The service worker never caches `/api` or in-app (RSC) data.** It reloads only when the person presses "Update".


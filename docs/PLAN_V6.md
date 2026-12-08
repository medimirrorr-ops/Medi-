# MediMirror plan v6 (2026-12-08)

Written for the team building and testing MediMirror. The earlier plan, `PLAN_V5.md`, is complete (phases A–J).

## Phases

| # | Phase | What | Status |
|---|---|---|---|
| 1 | Install pop-up and scrolling | see notes below | done |
| 2 | Logo | see notes below | done |
| 3 | Schema everywhere | see notes below | done |
| 4 | FAQ | 9 categories in the order of a person's journey, 33 questions; every answer checked against what the app actually does | done |
| 5 | Patient: book, video, nearby doctors | see notes below | done |
| 6 | Portals connected | see notes below | checked |
| 7 | Skin model | see notes below | running |

**1. Install pop-up and scrolling**
- In `npm run dev`, a service worker that caches nothing (`public/sw-dev.js`) now registers, so the install pop-up appears again. It also clears caches an old production build left on `localhost:3000`.
- The phone keeps the app language even before sign-in (stored in `localStorage`).
- Scrolling at the top of the page could not be reproduced (phone and desktop, every text size). The likely cause was an old production service worker serving old code; the dev worker now removes it.

**2. Logo**
- The brand owner's three logo files are kept as supplied in `public/brand/source/`:
  - `app-icon.png`
  - `logo-horizontal.png`
  - `mark.png`
- They are also saved as WebP:
  - `medimirror-app-icon.webp`
  - `medimirror-logo.webp`
  - `medimirror-mark.webp`
- `scripts/brand.mjs` renders every other file from them:
  - mark-64/192/512, glyph, horizontal, stacked and dark-badge lockups;
  - og-image 1200×630;
  - PNG app icons (any, maskable, apple-touch) and the favicon.
- **Used in:**
  - the header and portals;
  - the favicon and manifest icons;
  - link previews (Open Graph, Twitter);
  - the schema.org logo.
- The service worker is now `mm-v6`.

**3. Schema everywhere**
- **Every public page:** Organization + MedicalOrganization (logo, slogan, languages, support and grievance contacts, services) and WebSite with a doctor SearchAction.
- **Each page's own type:**

  | Page | schema.org type |
  |---|---|
  | Home | WebPage + WebApplication + FAQPage |
  | About | AboutPage |
  | How it works | HowTo |
  | FAQ | FAQPage |
  | Support | ContactPage |
  | Role pages | Service |
  | Doctor directory | CollectionPage + ItemList |
  | Doctor profile | Physician |
  | Conditions | MedicalWebPage + MedicalCondition |
  | Breadcrumbs | BreadcrumbList |

- **Signed-in pages** (patient, doctor, shop, partner, admin, skin check, log-in and sign-up):
  - The organisation, the website and the page (SearchResultsPage / CollectionPage / ProfilePage / ContactPage / MedicalWebPage / WebPage), with its audience (Patient, Clinician, Pharmacy, delivery partner) and breadcrumbs.
  - No personal data: only the menu label of the page.
  - The doctor page inside the patient portal adds Physician with rating.

**5. Patient: book, video, nearby doctors**
- **Patient home**
  - "Your next visit" card with a one-tap "Join the video call".
  - "Use my location" (for this search only, not saved).
  - "Not finding a doctor here? Search on Google Maps": a plain link, clearly marked as not checked by MediMirror and not bookable.
- **Video room (Jitsi)**
  - **Already set when it opens:**
    - name;
    - the page language;
    - camera and microphone check;
    - 360p picture for mobile data.
  - **Choices:**
    - open in a new tab;
    - the Jitsi Meet app on phones;
    - inside the page, when `VIDEO_EMBED_ORIGIN` is set to a self-hosted Jitsi or 8x8 JaaS server. The public meet.jit.si limits embedded calls to 5 minutes, so it is not embedded.
- **Sahayak**
  - When a signed-in person asks about a doctor, the answer lists their nearest verified MediMirror doctors (from their saved location), each opening the booking page.
  - The AI is told about the same doctors.

**6. Portals connected**
- Patient → doctor (booking, shared skin check, chat, video) → prescription → shops within 5/10/20 km → order → delivery partner (pickup and delivery codes) → earnings, with notifications at every step.
- Covered end to end by `tests/test_platform.py::test_full_chain` and `e2e/care.spec.ts` ("care network").

**7. Skin model**
- Fine-tune `phone1` on HAM10000 plus PAD-UFES-20 phone photos.
- It is promoted only if the release gate in `docs/ML_TRAINING.md` passes.
- How to train it better (data, GPU, methods, who): `docs/ML_TRAINING.md`.

## Phase 8: home hero, footer, install pop-up (2026-12-08)

- **Hero:** the right side is a slide show (Consult a doctor → Medicines at home → Skin check).
  - **Behaviour**
    - Moves every 5 seconds while on screen.
    - Stops on touch, hover or keyboard focus, and never moves with "reduce motion".
    - Swipe on phones.
    - It scrolls only its own strip, never the page.
  - **Controls:** previous, next, dots and pause.
  - **Phone layout:** the hero grid uses `minmax(0,1fr)` so nothing overflows the screen.
- **Footer:** dark brand footer on the website and inside the app (portals and skin check).
  - **Contents**
    - Logo and about text.
    - 108 and 112 call buttons.
    - Link groups.
    - Languages.
    - Copyright and disclaimer.
  - **Phone:** each group is a closed section that opens on tap (native `<details>`).
  - **Desktop:** open columns.
  - **Install the app:** a card at the top of the footer, shown only when this browser can install it.
- **Install pop-up**
  - The home page shows it 3 seconds after opening.
  - Other pages show it after a second page or 30 seconds.
  - "Not now" hides it for 3 days (was 14).
  - It also works in `npm run dev` now (`public/sw-dev.js`).

## Nearby doctors: how it works and what Google Maps can and cannot do

- **Listed doctors**
  - They come from MediMirror's own database, after registration checks with the NMC or the state council.
  - Each has a location set at sign-up ("Use my location") or in Profile.
  - The API sorts them by distance (haversine) from the patient's saved location, or from "Use my location".
- **Google Maps**
  - **What we do:** a search link (`google.com/maps/search/?api=1&query=dermatologist near <lat,lng>`). It needs no API key and sends nothing to Google until the person taps it.
  - **What the Places API would add:** importing clinics automatically.
    - It costs money per request.
    - Google's terms limit storing results.
    - Places entries are not verified doctors, so they must never be shown as bookable MediMirror doctors.
  - **If wanted later:** a separate "Clinics on Google Maps" list, fetched live with a server-side key, labelled as unverified.

## Settings to know

| Setting | Where | Default |
|---|---|---|
| `VIDEO_BASE_URL` | API `.env` | `https://meet.jit.si` |
| `VIDEO_EMBED_ORIGIN` | web build env | empty (calls open in a new tab or the app) |
| `NEXT_PUBLIC_SITE_URL` | web build env | `http://localhost:3000` (set to the real domain for schema and link previews) |

## Phase 9: hero logos, install pop-up, Novu (2026-12-08)

- **Hero:**
  - the slide card has an app bar with the full MediMirror logo;
  - the brand mark sits faintly behind the card;
  - the kicker badge uses the mark.
  - The slide strip can be focused and moved with the arrow keys.
- **Install pop-up**
  - It appears at the top of the screen. On desktop it sits top-right, under the header.
  - "Not now" uses a new storage key, so old 14-day snoozes no longer hide it.
  - Only `/` and the language home pages (`/hi`, `/raj`…) count as the home page. `/faq` used to count by mistake.
- **Wordmark:** "Mirror" is now `#267A66`; it meets 4.5:1 contrast on white.
- **Novu notifications:** run next to the built-in ones. Setup and privacy details are in `docs/NOVU.md`.

| Setting | Where | Default |
|---|---|---|
| `NOVU_SECRET_KEY`, `NOVU_APPLICATION_IDENTIFIER` | API `.env` | empty (off) |
| `NOVU_SECRET_KEY`, `NOVU_INBOX=1` | web build env | empty / 0 |

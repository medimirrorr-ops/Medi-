# MediMirror: build plan (v3, Dec 2026)

This is the working plan for turning the current prototype into a real web app.
It follows `MediMirror Updated Project Plan.docx` (v2) and records what the code
review found.

## 1. Where the code stands today (audit, 7 Dec 2026)

> The old prototype (`frontend/`, `backend/`) was removed on 7 Dec 2026. The design reference is now in `docs/reference/`.

| Part | What exists | Problem |
|---|---|---|
| `frontend/` (Expo, React Native) | 7 screens, axios calls to the backend | Not the web-first app the plan describes. Kept for later (phase 6). |
| `frontend/web/` (Next.js) | 11 screens, landing page, condition pages, i18n, Dexie, policy | **The "AI" is fake.** `onnxWorker.ts` guesses from average pixel colour, and the spot size comes from `Math.random()`. No `package.json` (only `package.next.json`), no ONNX model, demo data is hard-coded, `ignoreBuildErrors: true`. |
| `backend/main.py` (FastAPI) | `/v1/predict`, Grad-CAM, Postgres | If the model file is missing it returns **made-up probabilities**. "Symptom fusion" adds fixed numbers to class probabilities. For Fitzpatrick type 5 or 6 it **lowers melanoma confidence by 10 points**, which is the most dangerous error the app can make. `/predict` skips consent. CORS is open to everyone, photos are stored as base64 in the database, and the routes absorbing fake socket.io traffic should go. |
| `backend/medimirror_best.h5` | Keras EfficientNet-B0 | No training code, no split manifest, no metrics. The plan says earlier splits were by image (leaky), so its numbers can't be trusted. |
| Training notebook | Mentioned in the plan | **Missing from the repo.** |
| Design | `docs/reference/medimirror_v2_interactive_design_fixed.html`, Tailwind tokens | Usable as the visual reference. |

## Status (8 Dec 2026, second pass)

| Phase | Status |
|---|---|
| 1. Model | Pipeline done and smoke-tested. **Waiting for the Kaggle GPU run** → `ml/artifacts/`. This is the only blocker for real results. |
| 2. Core + API | Done. `packages/core` 9 tests, `services/api` 7 tests. Golden parity holds across training, browser, TS and API. |
| 3. Web app | Done. Covers onboarding + consent, scan, on-device inference, 4 result states, gated Grad-CAM, spots, timeline, compare, doctor report, settings, PWA. |
| 4. Content / languages / SEO | **Code done.** 15 languages: en, hi, raj, pa, gu, mr, bn, ta, te, kn, ml, or, as, ur (RTL) and bho. Translations cover the app, the landing page, the ABCDE guide and 7 condition pages, statically generated per language (`/pa`, `/ur/conditions/mel` …) with hreflang and a multilingual sitemap. A script-aware font stack is self-hosted. `npm run check:i18n` runs on every build. Axe (WCAG 2 A/AA) is clean on the tested pages. **Waiting on people:** native-speaker review of each language (`docs/TRANSLATIONS.md`) and clinician review of the content (`docs/CONTENT_REVIEW.md`). |
| 5. Hardening | **Code done.** Strict CSP, model integrity hash, photos encrypted at rest (AES-256-GCM, non-extractable key, wiped by "delete everything"), on-device latency shown in Settings. `ml/external_eval.py` (PAD-UFES-20 or any CSV, by Fitzpatrick group, patient-level CIs) and `ml/calibrate_quality.py` are ready. **Waiting on data:** run external eval after training; calibrate quality thresholds on 100+ real phone photos. |
| 6. Beta | **Partly done.** Done: installable PWA with an install prompt, calendar (.ics) re-scan reminders, a text summary shared via the share sheet / WhatsApp (no photos), and the report switchable to English for the doctor. Not done, needs decisions: account sync (needs a backend account, privacy notice, India hosting) and a React Native app (the installable PWA covers this for now). Regulatory questions: `docs/REGULATORY.md`, need a qualified advisor. |

## 2. Target architecture

```
medimirror/
  apps/web/        Next.js 14 (App Router, TS strict, Tailwind): marketing pages + /app PWA scan tool
  packages/core/   policy, types, i18n strings, golden tests (shared by web, API and later mobile)
  ml/              training pipeline, meta.json, model card, golden images
  services/api/    FastAPI: optional cloud inference (consented), feedback, evaluation
  docs/            plans, decisions log
  frontend/, backend/  old code, kept until the new app replaces it, then deleted
```

Flow: camera → quality gate → Web Worker runs `medimirror.onnx` (onnxruntime-web) →
`softmax(logits / T)` → policy from `meta.json` → result → encrypted IndexedDB →
timeline and PDF report. The backend is optional and is called only when the user
consents for that scan.

## 3. Phases

### Phase 1: Real model (ML), code done 8 Dec 2026, waiting for the Kaggle run
- `ml/train_ham10000.py` (PyTorch + timm), run on a Kaggle GPU (about 1–1.5 h on a T4).
- Lesion-level 71/14/14 split, manifest and SHA-256 saved, test set run once.
- EfficientNet-B0 trained in two phases, phone-like augmentation, softened class sampler, checkpoint chosen by validation balanced accuracy.
- Temperature scaling, then τ_urgent (≥90% of melanoma + BCC flagged) and τ_conf (abstain on the least confident 10%), both fitted on validation only.
- Test report: per-class sensitivity, specificity and AUROC with 95% CIs, ECE, policy table, share of melanomas told "low concern".
- Grad-CAM plus a weight-randomisation sanity check.
- ONNX export, parity within 1e-3, `meta.json`, 10 golden images with expected logits, auto-generated model card.
- **Exit:** ONNX parity passes and the release gates are reported honestly (pass or fail).

### Phase 2: Core and backend
- `packages/core`: one TypeScript policy that reads `meta.json`, with unit tests and a golden test.
- `services/api`: rewritten FastAPI on onnxruntime (no TensorFlow): same ONNX file, same policy, no fake fallback, no probability hacks, consent on every route, rate limit, CORS allow-list, photos never stored without consent, Postgres through SQLAlchemy and Alembic, pytest suite, Dockerfile.
- **Exit:** API tests green; API output matches browser output on the golden images.

### Phase 3: Web app rebuild (UI/UX)
- Fresh `apps/web` scaffold (TS strict, no ignored build errors), design tokens from the prototype, component kit (Button, Card, Pill, RiskBadge, Sheet).
- Screens: Welcome + consent + language → Home → Scan (camera, square crop, live blur/light/distance check, ruler) → Analyzing → Result (4 states, words before numbers, Grad-CAM only if it passed sanity checks) → Spot timeline (side-by-side) → Body map → Doctor report PDF → Settings (export / delete everything).
- Real inference in a Web Worker (WASM, WebGPU when available), encrypted Dexie store, service worker for offline use, no demo data.
- Accessibility: 44 px targets, 4.5:1 contrast, risk shown in words as well as colour.
- **Exit:** full flow works in airplane mode on a phone; Playwright end-to-end tests pass.

### Phase 4: Content, Hindi, SEO
- Marketing home, condition pages (MDX, reviewer and date), ABCDE guide, FAQ, hreflang, sitemap, full Hindi.
- **Exit:** Lighthouse ≥ 90, axe clean, Hindi reviewed by a native speaker.

### Phase 5: Validation and hardening
- External tests: PAD-UFES-20 (phone photos), DDI / Fitzpatrick17k (skin tones), reported separately.
- Device latency on a named mid-range Android phone; Sentry; CSP; model integrity hash.
- **Exit:** results in the model card; limits page updated.

### Phase 6: Beta
- Optional account sync (Supabase, Mumbai), reminders, WhatsApp share, React Native app reusing the ONNX file.
- Regulatory advice before any public release.

## 4. Rules that don't bend
- No fake outputs anywhere. If the model isn't loaded, the app says so.
- Nothing may lower melanoma or BCC risk after the model: no skin-tone or symptom tweaks to probabilities. Symptoms can only make the advice more cautious, through a separate documented rule.
- Never "diagnosis", "safe", "benign" or "cancer-free".
- Every published number comes from the sealed test or an external set.

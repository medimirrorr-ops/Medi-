# MediMirror v4: rural skin-care network (plan, 8 Dec 2026)

## Vision
In rural India the hospital is often far away, booking is hard, and medicines are not always in the nearest shop. MediMirror links four kinds of people on one fast, multilingual web app that can also be installed as an app:

1. A **patient** checks a skin spot with on-device AI, books a doctor, receives a digital prescription and gets the medicines (picked up or delivered).
2. A **doctor** (government hospital, PHC or private) gets bookings, sees the patient's shared skin scans and writes a prescription.
3. A **medical shop** gets each prescription automatically if it is nearby, ticks which medicines it has, and prepares the order.
4. A **delivery partner** (local unemployed youth who register) picks up from the shop, delivers to the patient's home, and earns a fee per delivery.

The main focus is skin conditions. The AI checks skin spots, and the public doctor listing highlights skin specialists. Doctors can still take any patient.

## The main flow
```
Patient                 Doctor                  Medical shops (nearby)        Delivery partner
───────                 ──────                  ──────────────────────        ────────────────
Skin check (AI, offline)
Find doctor ─ book slot ─▶ accepts / reschedules
(share scan: optional)    sees scan + history
                          writes prescription ──▶ auto-sent to shops within 5 km
                                                  (10 / 20 km if none respond)
                                                  tick each medicine: have / don't
◀──────────── offers: "Shop A has all 4, 1.2 km, ₹340" ─────
choose shop + pickup or delivery
  pickup: go to shop, show code ─────────────────▶ hand over, mark done
  delivery: ─────────────────────────────────────▶ order ready ──▶ job offered nearby
                                                                   partner accepts
                                                  pickup code ◀── partner collects
◀────────────────────────────── partner delivers, patient gives delivery code ──
                                                                   fee added to earnings
```

## Users and what each one sees
| Role | Signs up with | Sees | Cannot see |
|---|---|---|---|
| Patient | phone, name, village/pincode, location | own scans, bookings, prescriptions, offers, orders | other patients |
| Doctor | phone, name, medical registration no. (NMC/state council), facility, specialty, slots | own appointments, shared scans of their patients | patients who did not book them |
| Medical shop | phone, shop name, drug licence no., location, hours | medicine lists of nearby requests, the patient's first name and area; full contact only after the patient chooses the shop | the diagnosis or skin photos |
| Delivery partner | phone, name, vehicle, ID proof no., service area | open jobs near them (pickup area, drop area, fee); the exact address only after accepting | prescriptions, medicine names (sealed packet) |

Doctors and shops act only after **verification** (registration / licence number checked). For now an internal command does this; it is not a public role. Delivery partners are verified the same way before their first job.

## Rules that do not bend
- No fake outputs. The skin AI shows real model results, gated by quality and safety rules. If the model is not ready, it says so.
- The AI never says "diagnosis", "safe", "benign" or "cancer-free". Symptoms can only raise caution.
- A prescription is shared with shops only with the patient's consent. The patient gives it once at booking, as a checkbox that is on by default, and can turn it off for each prescription.
- Least data: shops see medicines, not diagnoses. Partners see addresses only after accepting a job. Every handover is confirmed with a one-time code.
- Schedule X and narcotic medicines are never offered for delivery (they are flagged per item). Any medicine that legally needs one requires a prescription.
- All audio and text is in the user's language. 15 languages today.

## Architecture
```
apps/web (Next.js 15, PWA)          services/api (FastAPI)             Postgres (SQLite in dev)
 public SEO pages (SSG, 15 langs)    /auth  (phone + password, JWT     users, doctor/shop/partner profiles,
 /app  skin check (offline, ONNX)     in httpOnly cookie)               slots, appointments, scans_shared,
 /patient /doctor /shop /partner     /doctors /appointments            prescriptions(+items, files),
 audio guide (Web Speech API)        /prescriptions /offers            pharmacy_requests(+item status),
 Next rewrites /api → FastAPI        /orders /jobs /notifications      orders, deliveries, earnings,
 (same origin; CSP connect 'self')   /predict (skin model, consented)  notifications, audit_log
                                     uploads on disk (S3 later)
ml/ train_ham10000.py → medimirror.onnx + meta.json (shared by browser and API)
```
- **Location:** browser GPS or pincode. Distances use the haversine formula on lat/lng. Directions open in Google Maps by link. No map tiles are loaded, which keeps the app fast and private.
- **Notifications:** an in-app inbox, polled every 15 s, with a badge. Later: SMS / WhatsApp (needs a provider account) and Web Push.
- **Payments:** cash / UPI on pickup or delivery is recorded in the app. An online gateway (Razorpay / UPI intent) comes later and needs a merchant account.
- **Audio:** each page has a "Listen" narration in the current language, using the Web Speech API. It works offline on Android, which has Google voices for most Indian languages. Rajasthani and Bhojpuri fall back to a Hindi voice. "Auto-read on every page" can be turned on in the header. Later: Bhashini (Government of India TTS) for languages without device voices.

## SEO (public pages, all in 15 languages, hreflang + sitemap + JSON-LD)
- Home, How it works, Skin conditions (7 pages), ABCDE guide.
- For patients, For doctors, For medical shops, For delivery partners (each with a sign-up CTA).
- **Doctor directory:** `/doctors` and `/doctors/<id>`, listing verified doctors by city and specialty, skin specialists first. Uses JSON-LD `Physician`.
- Dashboards are `noindex`.

## ML (skin model)
- Data: HAM10000 (10,015 images, from the Dataverse download) with a lesion-level 71/14.5/14.5 split. Extra test: ISIC 2018 Task 3 test set (1,512 images, same sources, never used for training).
- Now: EfficientNet-B0 trained on this laptop's CPU (balanced sample of 4,000 images per epoch, about 12 epochs, around 2.5 h), then temperature scaling, thresholds, sealed test, Grad-CAM sanity check, ONNX, golden images and model card. Every metric is reported, pass or fail.
- Later: a full GPU run (Kaggle T4) with the same script for better accuracy, and PAD-UFES-20 for phone photos.

### Result of the local run (2026-12-07, `ml/artifacts/`, model card in `ml/artifacts/MODEL_CARD.md`)
Trained 11 fine-tune epochs, best epoch 7. Numbers on the sealed HAM10000 test split (1,443 images, lesion-disjoint) unless noted.

| Measure | Value | Gate |
|---|---|---|
| Balanced accuracy (7 classes) | 72.2% | none |
| AUROC melanoma / BCC / akiec | 0.90 / 0.99 / 0.93 | none |
| Melanoma + BCC told "see a doctor soon" | 89.0% | ≥ 90%: **fail** (val 92.3%: pass) |
| Melanomas told "low concern" | 10.6% | ≤ 5%: **fail** |
| Calibration error (ECE) | 0.034 | ≤ 0.05: pass |
| Grad-CAM sanity (randomisation test) | passes, CAM equals autograd Grad-CAM | pass |
| ONNX vs PyTorch | 8.6e-06 max difference | pass |
| ISIC 2018 test, never seen (1,511 images) | 92.4% of must-flag spots told "see a doctor soon"; 7.6% of melanomas "low concern" (95% CI 1.9–14.6%) | reported only |

> **Superseded.** These numbers are from the first model. It was replaced by the CPU fine-tune `2026.12.08-cpu3`, which was checked on the same sealed test split:
> - balanced accuracy 74.8%;
> - urgent spots caught: 90.7% (passes);
> - melanomas called "low concern": 8.1% (still fails);
> - ISIC 2018 melanomas called "low concern": 5.3%.
>
> See `ml/artifacts/MODEL_CARD.md` and `docs/PLAN_V5.md` §7.

Two safety gates fail, so the app labels this a **preview model** in a banner that states the melanoma miss rate. The
next step is a full-resolution GPU run (all images every epoch, more epochs) with the same script, then the gates again.

## Phases
| # | Phase | Exit criteria | Status |
|---|---|---|---|
| 7 | ML trained locally | `ml/artifacts/` exists, metrics and release gates in the model card, app shows the real model (no demo banner), parity tests pass | Done. Real model installed; 2 safety gates fail → shown as "preview" |
| 8 | Accounts and roles | sign up / log in for 4 roles, role-based dashboards, verification command, API tests | Done |
| 9 | Doctors and booking | doctor profile and slots, public directory, patient booking with optional shared scan, doctor accepts or completes | Done |
| 10 | Prescriptions → shops | doctor writes Rx (items and optional photo), auto-broadcast by distance, shop ticks items, patient sees offers and chooses | Done |
| 11 | Pickup and delivery | order codes, job offers to nearby partners, accept / pickup / deliver, earnings | Done |
| 12 | Audio and new translations | Listen on every page, auto-read toggle, all new strings in 15 languages | Done (Web Speech API; Rajasthani and Bhojpuri read with a Hindi voice) |
| 13 | SEO pages | role pages, doctor directory, JSON-LD, sitemap | Done |
| 14 | Hardening | end-to-end test of the whole chain (4 browsers, 4 roles), rate limits, audit log, axe, build | Done: `e2e/care.spec.ts` runs the whole chain in 4 browser contexts |
| 14a | Security and compliance | consent and re-consent, data export and delete, password policy, lockout, log out everywhere, encrypted uploads, Origin check, security headers, trusted proxies, production config checks, grievance / privacy / terms pages, admin verification portal with audit log, retention purge | Done: `tests/test_security.py`; map in `docs/COMPLIANCE.md` |
| 14b | Telemedicine features | video visits (Jitsi), visit chat, ratings, printable prescription, medicine reminders, emergency button | Done; comparison in `docs/COMPETITORS.md` |
| 14c | Sahayak assistant | helper in all 15 languages that greets and speaks when the language changes; AI answers with `ANTHROPIC_API_KEY`, help topics without | Done |
| 14d | Deployment | Alembic migrations, Dockerfiles, `docker-compose.yml` (Postgres + API + web), `.env.example` files, `gen-secrets` / `check-config` | Done; compose file validated, image build not yet run (no Docker daemon on the dev machine). See `docs/DEPLOY.md` |
| 15 | Pilot (needs people) | one district: 5 doctors, 10 shops, 10 partners, native-speaker and clinician reviews, legal sign-off | Needs people |

## Defaults chosen (change any time)
- Login: phone number + password. OTP by SMS needs a paid provider (MSG91, Twilio and similar). The code is ready to plug it in.
- Payment: cash / UPI recorded at handover. No gateway yet.
- Delivery fee: ₹20 base + ₹8 per km (pharmacy → patient), shown before the patient confirms. The partner keeps 100% during the pilot.
- Search radius: 5 km, widening to 10 and then 20 km when no shop answers within 30 minutes. In the MVP, widening happens when the patient taps "search wider".
- App store: the installable PWA comes first. Later a Play Store build as a Trusted Web Activity, without rewriting the app.

## Needs a person or an account (cannot be done in code)
SMS / WhatsApp provider, payment merchant account, hosting (India region), and verification staff for doctors and shops. Legal advice is needed on telemedicine (Telemedicine Practice Guidelines 2020), e-pharmacy and delivery rules (the draft e-pharmacy rules), and DPDP Act 2023. Native-speaker review of the 15 languages and clinician review of the skin content are also needed.

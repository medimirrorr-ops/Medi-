# Compliance map (India)

**This is not legal advice.** It lists what the code already does for each Indian law or guideline that applies, and
what still needs a lawyer, a regulator or a person. For the skin check as a possible medical device (CDSCO), see
`docs/REGULATORY.md`.

## Digital Personal Data Protection Act, 2023 (DPDP)
| Duty | What the code does | Where |
|---|---|---|
| Notice and consent before collecting data | Sign-up needs a ticked consent box linking `/privacy` and `/terms`; the version and time are stored. When the notice changes (`CONSENT_VERSION` in `models.py`), users are asked to agree again before they continue. | `routes_auth.py`, signup page, `CareShell` |
| Consent for each use of health data | A skin photo leaves the phone only in three cases, each with its own action:<br>• **Server analysis:** a consent box ticked for that photo. The photo is analysed and not stored, and the API refuses a request without the box.<br>• **"Save to my health record":** stored encrypted; the patient can delete it.<br>• **Sharing with a doctor for a booking:** each booking has its own consent box. | scan page, `POST /v1/predict`, `/patient/records`, `routes_care.py` |
| Purpose limitation and data minimisation | Shops see medicine lists, never notes or photos. Delivery partners see only areas until they accept a job, and never medicine names. Doctors see only the patients who booked them. | API role checks, tested in `tests/test_platform.py` |
| Right to access | "Download my data" in the profile exports everything held about the user as JSON, including saved skin checks and support tickets. | `GET /v1/auth/export` |
| Right to erasure | "Delete my account" removes name, phone, email, ABHA number, address, Google link, saved and shared photos, and support tickets. Prescriptions and orders are kept without contact details, because medical and drug records have legal retention periods. | `DELETE /v1/auth/me` |
| Storage limitation | Saved and shared photos are deleted after `SCAN_RETENTION_DAYS` (default 180), and one-time codes after a day, by `python -m app.cli purge`. The installed app keeps only name, role and language for offline start (`mm-me`), never health data. The service worker never caches `/api`. | `cli.py`, `lib/auth.tsx`, `public/sw.js` |
| Security safeguards | Passwords hashed with scrypt. One-time codes: keyed hash, 5 minutes, 3 attempts, one per minute, tied to the email address they were sent to; login and reset requests do not reveal whether an account exists. Google sign-in never takes over an account by email alone. Images are size-checked before decoding. httpOnly, SameSite, Secure session cookie; log out everywhere; login lockout; rate limits; Origin check on every write; uploads encrypted with AES-256-GCM, EXIF location data removed; HSTS, no-referrer and other security headers; no secrets in code; production refuses to start with weak secrets. | `security.py`, `main.py`, `crypto.py`, `common.py`, `config.py` |
| Grievance redressal | `/grievance` shows the officer's name and email from settings (required in production). | `GET /v1/legal` |
| Children | Sign-up asks the user to confirm they are 18 or older, or that a parent or guardian is signing up for them. Verifiable parental consent (Section 9) is **not built**; a lawyer must say what is needed. | consent text |
| Processors | The privacy notice lists them:<br>• the hosting provider (in India);<br>• the email service (one-time codes);<br>• Google (only for people who choose "Continue with Google");<br>• Anthropic (Sahayak questions only, when the AI is turned on; no names or health records are sent);<br>• Jitsi (video visits).<br>The notice changed, so `CONSENT_VERSION` is now `2026-12-v2` and existing users are asked to agree again. | `/privacy` |

**Still needed:** the DPDP Rules' exact notice format and breach-reporting timelines (to the Data Protection Board and
to users); a written breach-response plan; a data-processing agreement with each processor; a decision on whether
MediMirror is a Significant Data Fiduciary.

## Information Technology Act, 2000 and IT (Intermediary Guidelines) Rules, 2021
- Terms of use and a privacy notice are published (`/terms`, `/privacy`).
- A grievance officer is named, with an email, on `/grievance` and in the footer of every page.
- The admin audit log records verifications, suspensions, exports and deletions (`/admin/audit`).
- **Still needed:** a lawyer's review of both documents; the complaint acknowledgement and resolution timelines in
  the grievance process (24 hours / 15 days) must be run by a person.

## Telemedicine Practice Guidelines, 2020 (Board of Governors, NMC)
| Rule | What the code does |
|---|---|
| Only registered medical practitioners | Doctors give their NMC or state council registration number; an admin checks it before the doctor can act; the number is shown on the doctor's card and on every prescription. |
| Patient consent | Every booking asks for consent; for a video call, the text says the doctor may ask the patient to come in person. |
| Identity of both sides | Patients and doctors sign in with a phone number and password, a one-time code, or Google (after registering a phone number); the prescription shows the patient's name and the doctor's name, qualification, registration number and address. |
| Prescription format | The printable prescription follows the guidelines' fields (`components/RxSheet.tsx`) and records whether the consultation was video or in person. |
| Records | Appointments, chat messages and prescriptions are stored and can be exported. |
| Emergencies | Every page has an Emergency button (108, 112, Tele-MANAS 14416). Sahayak points to these numbers when a message sounds urgent. |

**Still needed:** the app does not stop a doctor from prescribing List B or Schedule X medicines on a video call.
The guidelines restrict what can be prescribed by teleconsultation (Lists O, A, B and Prohibited). A drug database
with these lists is needed so the prescription form can block them. Until then, doctors are responsible.

## Drugs and Cosmetics Act, 1940 and Rules, 1945
- Shops must give a drug licence number; an admin checks it before the shop can act.
- Shops only see prescriptions written by a verified doctor, and orders are filled against a prescription.
- Medicines go in a sealed packet; the delivery partner never sees what is inside.
- **Still needed:** e-pharmacy rules are still in draft (Draft Drugs and Cosmetics (Amendment) Rules, 2018 on
  e-pharmacy). MediMirror only connects a patient with a licensed local shop and does not sell medicines itself. A
  lawyer must confirm that this model is allowed in each state where it runs. Schedule H1 and X sale registers are
  kept by the shop, not the app.

## Consumer Protection (E-Commerce) Rules, 2020
- Prices come from the shop and are shown before the patient chooses; the delivery fee is shown before booking
  (₹20 + ₹8 per km).
- **Still needed:** the seller details and the return and refund policy on each order, once payments are added.

## Advertising and claims
- The Drugs and Magic Remedies Act and NMC ethics rules restrict health claims. The app never says "diagnosis",
  "safe", "benign" or "cancer-free"; `scripts/check-locales.mjs` checks every language for these words.
- Doctor ratings show the average only. Patients' names are never shown with a review.

## What needs a person (cannot be done in code)
1. A lawyer reviews `/privacy`, `/terms`, `/grievance` and this map.
2. A real grievance officer who answers within the legal timelines.
3. A regulatory consultant answers the CDSCO question in `docs/REGULATORY.md`.
4. A dermatologist reviews the condition pages (`docs/CONTENT_REVIEW.md`).
5. Someone answers support tickets at `/admin/support`.
6. Native speakers review the translations (`docs/TRANSLATIONS.md`). Until then, the Sahayak assistant explains the
   app in each language, but it does not replace this review.

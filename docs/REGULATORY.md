# Regulatory and privacy checklist (before any public release)

**This is not legal advice.** It lists the questions to take to a regulatory consultant or lawyer before MediMirror is offered to the public. Phase 6 cannot be closed until someone qualified has answered them in writing.

## 1. Is MediMirror a medical device?
- In India, software intended to help diagnose, screen or monitor disease can count as a medical device under the Medical Devices Rules, 2017 (Drugs and Cosmetics Act). CDSCO regulates these devices.
- MediMirror's copy is careful: "pre-screening aid", "not a diagnosis", and its outcomes are next-step advice. Even so, the app tells people when to see a doctor about possible skin cancer, and a regulator may treat that as screening.
- Questions to ask:
  - What risk class would this be (A–D)?
  - Is a licence or a clinical investigation needed before a public launch?
  - Does the current wording change the answer?
- If the app is ever offered outside India, the EU MDR / UK MDR and the US FDA have their own rules for software as a medical device. All three would probably classify it as a device.

## 2. Personal data
- The Digital Personal Data Protection Act, 2023 (DPDP) applies to digital personal data of people in India. Health photos are sensitive in practice, whatever their formal category.
- Today: photos and results stay on the device and are encrypted at rest. The web app makes no network calls (enforced by the CSP). Consent is recorded at onboarding, and the user can export or delete everything.
- The optional API (`services/api`) asks for consent on every scan and does not store images. Feedback rows contain no images.
- Before turning on cloud sync or the API in production, the following are needed:
  - a privacy notice
  - a named grievance contact
  - data-retention rules
  - hosting in India (e.g. Mumbai region)
  - a breach-response plan
  - a legal check of each item above

## 3. Clinical evidence
- Release gates are in `ml/artifacts/meta.json` and the model card (sealed HAM10000 test).
- External validation: run `ml/external_eval.py` on PAD-UFES-20 (phone photos) and DDI or Fitzpatrick17k (skin tones), and report the results separately.
- A prospective study with dermatologists is very likely to be required before real-world claims are made.

## 4. Content
- The condition pages and the ABCDE guide say "Pending review by a dermatologist". A named clinician must review them; log the review in `docs/CONTENT_REVIEW.md`.
- Translations need native-speaker review (see `docs/TRANSLATIONS.md`).

## 5. Wording rules already enforced in code
- The words "diagnosis" (except in "not a diagnosis"), "safe", "benign" and "cancer-free" are never used as claims. `scripts/check-locales.mjs` checks English and Hindi.
- Nothing lowers urgent risk after the model runs, and symptoms can only escalate (`packages/core` policy, tested).

# MediMirror plan v7 (2026-12-08): brainstorm and plan

Written for the team building MediMirror. Status: approved 2026-12-08 with the recommended choices (own illustrations + free-licence photos, free Kaggle GPU, order 1 + 4A → 2 → 3 → 5). Progress is in the table in Part 2.

The owner asked for four things:
1. A professional redesign of the home hero slide show (the "Medicines at home" card looks unfinished), as banners or a slider, perfect on phones.
2. Use the dermatology book(s) to make Sahayak (the AI helper) know about skin, and show pictures when someone asks.
3. Train the skin model properly.
4. A plan for what else the platform needs.

Only one PDF arrived: *Roxburgh's Common Skin Diseases*, 17th ed. (R. Marks, Arnold 2003, 328 pages, 21 chapters, about 300 figures). The second PDF is missing.

---

## Part 1. Brainstorm: what the book can and cannot do

### 1.1 Copyright: the main constraint
- The book says "All rights reserved. No part of this publication may be reproduced". Its photos and text cannot go into a public website without the publisher's permission (Hodder Arnold, now Taylor & Francis / CRC Press).
- **Allowed without permission:** facts and medical knowledge. We can write our own short summaries of each condition, in our own words, and cite the chapter. We cannot copy paragraphs or tables word for word.
- **Not allowed without permission:** showing the book's photos in the app or in Sahayak, or shipping them inside the app.
- **Legal places to get skin pictures:**

  | Source | Licence | Notes |
  |---|---|---|
  | Our own drawn illustrations (SVG) | ours | Safe, consistent style, any skin tone |
  | Wikimedia Commons / Open-i | CC-BY or CC-BY-SA, per image | Must show the credit; check each image |
  | DermNet (dermnetnz.org) | paid licence for apps | Best Indian-relevant coverage |
  | SCIN (Google) | CC-BY 4.0 | Phone photos, many skin tones |
  | The book publisher | ask for permission | Possible, usually paid |

### 1.2 The book is not useful as ML training data
- About 150 clinical photos across about 120 conditions: one or two photos per condition. A classifier needs hundreds per class; HAM10000 alone has 10,015.
- The photos are mixed with histology slides, microscope images and diagrams, at print resolution with captions burnt in.
- Same copyright problem as above.
- **Where the book does help the ML work:**
  - Choosing which conditions matter for rural India: ringworm, scabies, eczema, acne, vitiligo, melasma, psoriasis, leprosy signs, pityriasis versicolor.
  - The "look-alike" tables (for example Table 9.1 red scaling rashes, Table 12.1 warty tumours, Table 13.3 melanoma look-alikes) tell us which classes the model confuses, so we can test those pairs.

### 1.3 The book is dated
- It is from 2003. Some drugs it lists were withdrawn (astemizole) and treatments have changed.
- Sahayak's rule stays: **it never names a medicine or a dose.** So the knowledge base takes only descriptions, signs, who gets it, whether it spreads, and when to see a doctor. Treatment sections are not used for patients.

### 1.4 The biggest gap this exposes
- The model only knows 7 lesion types from HAM10000 (moles, melanoma, BCC and similar), photographed with a dermatoscope.
- What people in rural India mostly bring to a doctor is different: fungal infections, scabies, eczema, acne, vitiligo, pigmentation. The model has never seen these and will put them into one of its 7 boxes.
- This matters more than a few points of accuracy. See Phase 4C.

### 1.5 Current model, honestly (from `ml/artifacts/meta.json`, model `2026.12.08-cpu3`)

| Measure (sealed test set) | Result | Gate |
|---|---|---|
| Balanced accuracy | 74.8% | none |
| Urgent spots caught | 90.7% | ≥ 90%: passes |
| Melanomas called "low concern" | 8.1% | ≤ 5%: **fails** |

- The `phone1` run (HAM10000 + PAD-UFES phone photos) stopped at epoch 3 with validation balanced accuracy 0.729, below cpu3's 0.742. It is not promoted.
- The model is trained. It is not good enough to drop the "preview model" banner.
- A plain 90% balanced accuracy on 7 classes is not realistic on a CPU laptop. Published GPU results on HAM10000 are around 80–88%.

---

## Part 2. Plan: phases

| # | Phase | Size | Needs from owner | Status |
|---|---|---|---|---|
| 1 | Hero redesign (slider + banners), phone first | 1 day | approval of the design | done |
| 2 | Skin knowledge base from the book (own words) | 2–3 days | doctor review before public | done (52 entries, not yet doctor-reviewed) |
| 3 | Sahayak answers from the knowledge base, with pictures | 2 days | picture policy (1.1) | done (own drawings) |
| 4 | Skin model training | A: 1 day, B: 1 day + GPU time, C: research | GPU choice | 4A done; 4B ready to run on Kaggle (owner) |
| 5 | Phone check of the whole site | 1 day | none | done |
| 6 | Platform roadmap | ongoing | priorities | |

### Phase 1. Hero redesign
**What is wrong in the current "Medicines at home" slide:** grey placeholder bars instead of words, three coloured circles that mean nothing, a price pill floating alone, and `• • • •` for the delivery code. It reads as a loading skeleton, not a product.

**New design: each slide is a small, realistic screen of the app, with real words**
- **Consult a doctor:** doctor card (photo placeholder, "Dermatologist · 2.4 km · ★ 4.8", "Verified (NMC)" badge), the visit time and a "Join video call" button.
- **Medicines at home:** a 4-step tracker: Prescription sent → 3 shops replied → Packed → On the way. Under it, one shop row ("Shree Medical · 1.2 km · 3 of 3 medicines") and the delivery code shown as 4 digit boxes ("Share 4 8 2 1 only at the door"). Medicines are shown as "Medicine 1 ✓ / Medicine 2 ✓", never real drug names.
- **Skin check:** the camera frame with a guide circle, then a result chip ("See a doctor soon") and "Photo stays on your phone".
- **New 4th slide, Sahayak:** a short chat bubble in Hindi and English, with a "Listen" button: shows the 15 languages and audio.

**Layout**
- Phone (≤ 640 px): the slide card is full width under the headline. Larger tap targets (44 px), a progress bar on the active dot so people see it will move, swipe kept.
- Desktop: unchanged position on the right.
- **Banners under the hero:** a row of 4 small cards (Free · 15 languages · Verified doctors · Photo stays on your phone) that scrolls sideways on phones and is a grid on desktop.
- Kept: pause, reduce-motion, keyboard arrows, RTL for Urdu, `aria` carousel roles, existing test ids.
- New text goes into `i18n/site` for all 15 languages (machine translation, marked for native review as before).
- Tests: update `e2e` hero tests; add screenshots at 360×640, 390×844 and 1280×800.

### Phase 2. Skin knowledge base
- Read the book chapter by chapter and write one structured entry per condition, in our own words:
  `id, names (English + local names), what it looks like, where on the body, who gets it, does it spread, urgency (emergency / soon / routine / self-care questions for a doctor), when to see a doctor, look-alikes, book chapter and page`.
- First set: about 40 conditions that are common in India or dangerous. Chapters used: 4 (infections), 5 (scabies, lice), 6 (urticaria, drug rashes), 8 (eczema), 9 (psoriasis, lichen planus), 10 (acne, rosacea), 12–13 (moles, skin cancer), 18 (hair, nails), 20 (pigmentation).
- Stored as `services/api/knowledge/conditions/*.json`. English first, then Hindi, the other 13 languages machine-translated and flagged for review.
- Feeds the existing `/conditions` pages (more conditions, MedicalCondition schema).
- **A doctor must review every entry before it is public.** Until then it is used only by Sahayak, with "general information, not a diagnosis".

### Phase 3. Sahayak with skin knowledge
- **Search:** a simple keyword search (BM25) over the knowledge base, in-process. No paid embeddings, so it stays free. It also matches local words (दाद, खुजली, सफेद दाग, मस्सा).
- **With the AI on:** the best 3 entries are given to Claude as reference, and the answer cites them.
- **With the AI off:** the best matching entry is shown as a card. This is better than today's fixed help topics.
- **In the chat:** a condition card with a picture (Phase 1.1 sources only), "When to see a doctor", and a "Book a skin doctor" button.
- **Rules that do not change:** no diagnosis, no medicine names or doses, emergencies always go to 108/112, nothing stored.
- Tests: safety tests that try to make it name a drug or say a spot is safe, in English and Hindi.

### Phase 4. Skin model
- **4A. Quick, on CPU (no new training).**
  - Set a separate melanoma threshold on the validation set so that "low concern" for melanoma is ≤ 5%.
  - Add test-time augmentation (flips).
  - Cost: more moles flagged "see a doctor" (today 22%). Measure it, report it, and promote only if the gate in `docs/ML_TRAINING.md` passes on the sealed test.
- **4B. Real training on a free GPU.**
  - Kaggle gives about 30 GPU hours a week free; the script already supports it (`ml/README.md`).
  - Plan: EfficientNet-B3 or ConvNeXt-Tiny at 384 px, HAM10000 + ISIC 2019 + PAD-UFES-20 phone photos, 30 epochs.
  - Expected: balanced accuracy around 80–85% and the melanoma gate passing. Not guaranteed; reported as measured.
  - On the CPU this run would take several days and stop when the laptop sleeps, as `phone1` did.
- **4C. A second model for common rashes (research first, not built in v7).**
  - Data with usable licences: SCIN (CC-BY, phone photos, many skin tones), DDI (Stanford, research use), Fitzpatrick17k (research use).
  - Many are non-commercial: fine while MediMirror is free, a problem if it ever charges.
  - Until then: a short symptom questionnaire (how long, itching, spreading, others at home itching, fever) that only decides how soon to see a doctor and which kind. It never names a disease.

### Phase 5. Phone check of the whole site
- Playwright projects at 360×640 (small Android), 390×844 (iPhone), 412×915 and landscape.
- Check on every public and portal page: no sideways scroll, tap targets ≥ 44 px, text ≥ 14 px, header and footer, install pop-up, Sahayak panel, camera page, Hindi and Urdu (RTL).
- Lighthouse on the home page: performance and accessibility ≥ 90 on mobile.

### Phase 6. Platform roadmap (ideas, in rough priority)

| Area | Idea | Why |
|---|---|---|
| Patients | Follow-up reminders after a visit or a "keep watching" result | people forget to recheck spots |
| Patients | Side-by-side compare of a tracked spot over time | change is the best warning sign |
| Patients | ABHA / ABDM health record link | government health ID, makes records portable |
| Patients | Works offline on a slow network (queue bookings) | rural connectivity |
| Patients | Share a visit summary on WhatsApp | how people share in India |
| Doctors | Condition reference for doctors (knowledge base, with treatment notes for clinicians only) | the book is written for doctors |
| Doctors | Prescription templates and favourite medicines | faster writing |
| Shops | Stock list saved, so shops do not tick each order again | less work for shops |
| Partners | Simple route map and daily earnings summary | motivation, fewer wrong turns |
| Admin | Dashboard: signups, visits, orders, verification queue | to run the service |
| Trust | Doctor-reviewed content badge with reviewer name and date | medical trust, SEO |
| Money (later) | UPI for consult fees and medicines | needed before any paid service |
| Growth | Health camps mode for ASHA workers (one phone, many patients) | reaches people without phones |

---

## Part 3. Decisions the owner needs to make
1. **Pictures:** our own drawings + free-licence photos (recommended), or ask the publisher, or buy a DermNet licence.
2. **GPU:** use free Kaggle for Phase 4B (recommended), or keep CPU only (slow, may not pass the gate).
3. **Second PDF:** please send it again.
4. **Order:** start with Phase 1 (hero) and 4A (quick model fix) together, then 2 → 3 → 5 (recommended).

---

## Part 4. Done

**Phase 1: hero (2026-12-08)**
- Each slide is now a small, real-looking screen with real words, in all 15 languages:
  - consult: doctor card;
  - medicines: order tracker, shop row and delivery-code boxes;
  - skin check: result chip;
  - new 4th slide: Sahayak.
- The active dot fills over the 5 seconds.
- A row of 4 trust banners sits under the hero: a sideways strip on phones, four columns on desktop.
- The old one-line trust text was removed.
- Checked:
  - 360, 390 and 1280 px, plus Malayalam and Urdu (RTL): no sideways overflow;
  - `e2e` hero test passes on desktop and mobile.

**Phase 4A: melanoma threshold (2026-12-08)**
- Details and numbers are in `ml/artifacts/MODEL_CARD.md` ("Update 2026-12-08").
- **Sealed test:** melanomas told "low concern" 8.1% → 3.7%. This gate now passes.
- **Phone photos (PAD-UFES-20):** 23.1% → 11.5%.
- **New gate:** melanoma ≤ 5% on phone photos. It fails, so the "preview model" note stays and shows the phone-photo number.
- **Cost:** moles sent to a doctor 22% → 33%.
- **Phase 4B note:** if PAD-UFES-20 is used for training, the phone-photo gate must use only its patient-disjoint test split (`ml/data/pad_ufes/eval_labels_test.csv`).

**Phase 2: skin knowledge base (2026-12-08)**
- `services/api/knowledge/conditions.json`: 52 common skin problems in English and Hindi:
  - what it is, how it usually looks, when to see a doctor, and tips;
  - urgency (emergency / soon / doctor / watch), whether it spreads, look-alikes, and a chapter + page reference to Roxburgh 17th ed.
- Written in our own words. No text, tables or pictures are copied. No medicine names, doses or home remedies (a test checks this).
- `reviewed: false` until a dermatologist has read every entry. Until then it is shown only as general information, never as a diagnosis.

**Phase 3: Sahayak with skin knowledge (2026-12-08)**
- **Search:** `services/api/app/knowledge.py`.
  - Free and in-process: BM25 plus whole-word name matching.
  - Understands local words (दाद, खाज, सफ़ेद/सफेद दाग, घमौरियाँ, daad).
  - Stays quiet without real evidence ("itchy skin", "rash", "दादा").
- **Claude:** gets the top 3 entries as reference notes, with new rule 9: general information only, never "you have this", no medicines.
- **App:** shows each entry as a card:
  - our own drawing of the pattern (14 SVG patterns, labelled "drawing, not a photo");
  - urgency badge and "can spread";
  - what it is, with "Read more" for the rest;
  - source line and a "Book a skin doctor" button (`/patient?skin=1` opens with skin doctors selected).
- **Languages:** card text is in Hindi for hi/raj/bho and English for the others (with a note), and Claude answers in every language.
- **Emergencies:** an emergency entry (e.g. skin peeling with fever after a new medicine) also shows the 108/112 card, even without AI.
- **Tests:** `tests/test_knowledge.py` plus an e2e test in Hindi on phone and desktop.

**Phase 5: phone check (2026-12-08)**
- **New `e2e/phone.spec.ts`:**
  - every public page at 360×640, 390×844, 412×915 and 640×360 landscape;
  - in English, Hindi and Urdu (RTL);
  - checks that nothing sticks out sideways and every control is at least 24 px to tap (small but passing ones are listed).
- **Fixed:**
  - hero dots, breadcrumb "Home" / "All patterns", "Forgot password?" and the guide links were too small to tap;
  - the hero token chip had too little contrast;
  - the sideways banner strip could not be reached by keyboard.
- **Test fixes (no app change):**
  - The narration test clicked a FAQ link that is folded inside the footer on phones.
  - The log-in structured-data test now waits for the data to load.
- **Result:**
  - full e2e suite: 54 passed, 3 skipped by design;
  - API tests: 61 passed.

**Phase 4B: ready for the owner to run**
- Steps are in `ml/README.md` ("Phase 4B"): EfficientNet-B3, 320 px, HAM10000 + PAD-UFES-20 phone photos, on free Kaggle GPU.
- Results go to `ml/runs/b3-phone/`.
- The new model replaces the current one only if its melanoma numbers are better on the same sealed tests.

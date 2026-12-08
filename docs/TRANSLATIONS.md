# Translations

The app runs in 15 languages. English (`apps/web/src/i18n/en.ts`) is the source. Every other language has its own file in `apps/web/src/i18n/locales/<code>.ts`, and each file must contain every key. The care network (log in, the four portals, notifications, role pages, doctor directory) has a second source, `apps/web/src/i18n/care/en.ts`, with one file per language in `apps/web/src/i18n/care/locales/<code>.ts`. The checker covers both.

Audio: "Listen" uses the phone's own text-to-speech voices. Rajasthani and Bhojpuri have no voices on any platform, so they are read by a Hindi voice; Odia, Assamese and Urdu fall back to a Hindi (or Bengali) voice when the phone lacks one. Reviewers should listen to a few pages, not just read them.

| Code | Language | Script | Status |
|---|---|---|---|
| en | English | Latin | Source |
| hi | Hindi | Devanagari | Machine-assisted, **needs native review** |
| raj | Rajasthani (Marwari-based) | Devanagari | Machine-assisted, **needs native review** |
| pa | Punjabi | Gurmukhi | Machine-assisted, **needs native review** |
| gu | Gujarati | Gujarati | Machine-assisted, **needs native review** |
| mr | Marathi | Devanagari | Machine-assisted, **needs native review** |
| bn | Bengali | Bengali | Machine-assisted, **needs native review** |
| ta | Tamil | Tamil | Machine-assisted, **needs native review** |
| te | Telugu | Telugu | Machine-assisted, **needs native review** |
| kn | Kannada | Kannada | Machine-assisted, **needs native review** |
| ml | Malayalam | Malayalam | Machine-assisted, **needs native review** |
| or | Odia | Odia | Machine-assisted, **needs native review** |
| as | Assamese | Assamese (Bengali-Assamese) | Machine-assisted, **needs native review** |
| ur | Urdu | Perso-Arabic, right-to-left | Machine-assisted, **needs native review** |
| bho | Bhojpuri | Devanagari | Machine-assisted, **needs native review** |

Until a language is reviewed, the app shows a note under the language picker: "This translation has not been reviewed by a native speaker yet."

## How to review a language
1. Open `/<code>` (for example `/pa`), `/<code>/conditions` and the app with that language selected. Read every screen on a phone.
2. Fix wording in `locales/<code>.ts`. Run `npm run check:i18n` from `apps/web`. It must pass: it checks keys, `{placeholders}`, `|` list items, `*emphasis*` and banned claims.
3. Pay special attention to:
   - the four results (`out.*`), especially "Low concern, not an all-clear": it must **not** sound like reassurance;
   - "not a diagnosis" wording;
   - skin-tone words ("lighter / darker skin"): these should read neutrally;
   - medical names in `cls.*` and `cond.*`.
4. Add the reviewer's name, their qualification (native speaker; clinician if possible) and the date below, then set `REVIEWED.<code> = true` in `src/i18n/config.ts`.

## Terms flagged by the translators
- **All languages:** "sealed test", "lesion-level", "median" and "calibrated" have no everyday equivalents. They only appear in the FAQ and settings.
- **hi:** `region.hand` "हथेली" means palm and `region.foot` "पंजा" is narrower than "foot". The word "pigmented" was translated as "रंगीन".
- **raj:** "निसाण" (spot), "चामड़ी" (skin), "लोई" (blood), "बेगो" (soon). Someone needs to check whether these read naturally outside Marwari. "दाद-चकत्ता" for rashes may be too narrow.
- **bho:** "दाग", "चमड़ी", "अँजोर" (light).
- **pa:** "ਧੱਬਾ" for spot can sound like "stain". The word for diagnosis is "ਡਾਇਗਨੋਸਿਸ", transliterated from English.
- **ur:** "جلد" means both skin and soon, so "soon" is written as "جلدی" throughout. "تشخیص" for diagnosis is formal.
- **gu / bn:** "ડાઘ" / "দাগ" for spot. The Bengali skin-tone words "ফর্সা / শ্যামলা" need a sensitivity check.
- **mr:** "कर्करोग (कॅन्सर)" for cancer.
- **kn:** "ಗಾಯ-ಮಟ್ಟದ" for lesion-level actually means wound-level and needs fixing.
- **ml:** "പാട്" (spot), "മറുക്" (mole).
- **or / as:** the spellings of transliterated disease names, for example "ବେସାଲ୍ ସେଲ୍ କାର୍ସିନୋମା" and "কাৰ্চিন’মা".

## Reviews
| Language | Reviewer | Qualification | Date |
|---|---|---|---|
| — | — | — | — |

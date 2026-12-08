# Medical content review log

These pages are educational and must be reviewed by a qualified clinician (ideally a dermatologist) before public release:

- `/learn/abcde` (keys `abcde.*`)
- `/conditions` and `/conditions/<id>` for mel, nv, bcc, akiec, bkl, df, vasc (keys `cond.*`)
- The result texts in the app (`out.*`)

All of this text lives in `apps/web/src/i18n/en.ts`. After a review, update `CONTENT_UPDATED` in `apps/web/src/components/marketing/Content.tsx` and add a row below. If the English changes, the translations must be updated too.

| Date | Reviewer | Qualification | Pages | Changes |
|---|---|---|---|---|
| — | pending | — | all | Draft written 8 Dec 2026, not yet reviewed |

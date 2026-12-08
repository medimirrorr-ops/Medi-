# Novu notifications

Written for whoever deploys MediMirror. Status as of 2026-12-08.

MediMirror keeps its own notifications (the bell and the `/notifications` page in every portal). Novu runs **next to** them. With Novu switched on, every notification is also:
- shown live in the Novu inbox (a second bell in the portal header, with real-time updates);
- sent by email, to people who gave an email address.

You can add SMS, WhatsApp or push later in the Novu dashboard; MediMirror's code does not change.

## How it works

| Part | File | What it does |
|---|---|---|
| Trigger | `services/api/app/novu.py` | `notify()` also queues a Novu event. It is sent only after the database commit succeeds, from a background thread with a 6-second timeout. If Novu is slow or down, nothing breaks. |
| Workflow | `apps/web/src/lib/novu-workflow.ts` | Workflow `medimirror-notice`: an in-app step, then an email step. The words come from the app's own `n.<kind>` translations, in the person's language. |
| Bridge | `apps/web/src/app/api/novu/route.ts` | Novu Cloud calls this to run the workflow. It answers 404 when `NOVU_SECRET_KEY` is not set. |
| Inbox | `apps/web/src/components/NovuInbox.tsx` | `@novu/react` `<Inbox>` in the portal header. It is shown only when `/auth/me` returns `novu`. It uses an HMAC subscriber hash, so no one can read another person's inbox. |

**What Novu receives:**
- the account ID, the first name and the language;
- the email address, if the person gave one and `NOVU_SEND_EMAIL=1`;
- the notification itself: its kind, a link and the same few fields the app shows.

**What it never receives:**
- the phone number;
- photos;
- skin-check results.

The role rules still apply: shops never get diagnoses, and partners never get medicine names.

## Set it up

1. **Create a Novu account** at https://dashboard.novu.co. Pick the region; India users usually pick US or EU.
2. **Copy the keys:** in **Settings → API Keys**, copy the **Secret Key** and the **Application Identifier**.
3. **Set the API** in `services/api/.env`:
   ```
   NOVU_SECRET_KEY=<secret key>
   NOVU_APPLICATION_IDENTIFIER=<application identifier>
   ```
   For EU accounts, also set `NOVU_API_URL=https://eu.api.novu.co` and `NOVU_SOCKET_URL=wss://eu.socket.novu.co`.
4. **Set the web app** in `apps/web/.env.local`, or the hosting environment:
   ```
   NOVU_SECRET_KEY=<same secret key>
   NOVU_INBOX=1
   ```
   Rebuild the web app after this, because the security headers are fixed at build time.
5. **Publish the workflow to Novu.**
   - **In production:** the site must be live on https. Run this from `apps/web`:
     ```
     npx novu@latest sync --bridge-url https://<your-domain>/api/novu --secret-key <secret key>
     ```
     If you use the EU region, add `--api-url https://eu.api.novu.co`. Run it again after every change to `novu-workflow.ts`; a CI step is easiest.
   - **While developing:** run `npx novu@latest dev --port 3000`. It opens a tunnel to your local `/api/novu` and the Novu Studio, where you can test the workflow.
6. **Set up email in Novu:** in **Integrations**, add an email provider (for example Amazon SES, SendGrid or Resend) with a sender on your own domain. Without it, the email step does nothing; the in-app step still works.
7. **Restart the API.** Then sign in to a portal: a second bell appears in the header. Book a visit from a patient account, and the doctor's Novu bell updates live.

## Switching it off

Empty `NOVU_SECRET_KEY` in the API. The app goes back to its own bell only. Nothing else changes.

## Tests

- `services/api/tests/test_novu.py` checks four things:
  - nothing is sent by default;
  - nothing is sent after a rollback;
  - an event is sent after a commit, with the right fields and no phone number;
  - a Novu outage does not break the request.

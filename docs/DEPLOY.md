# Deploying MediMirror

MediMirror is three services: **Postgres**, the **API** (FastAPI, `services/api`) and the **web app** (Next.js, `apps/web`).
`docker-compose.yml` at the repo root runs all three. Put an HTTPS proxy (Caddy or nginx) in front of the web app.

## 1. Choose a server in India
Health data should stay in India. Pick an Indian region: AWS Mumbai/Hyderabad (`ap-south-1`/`ap-south-2`),
Azure Central India, GCP Mumbai/Delhi, or an Indian provider (E2E Networks, Yotta). The server needs 2 vCPU, 4 GB RAM
and Docker with the compose plugin. Point your domain's DNS at it.

## 2. Secrets
Never commit a `.env` file. `.gitignore` already blocks them, and only the `.env.example` files are committed.

```bash
cp .env.example .env
cd services/api && python -m app.cli gen-secrets   # prints JWT_SECRET and FILE_ENCRYPTION_KEY
```
Fill in `.env`:

| Variable | Required | What |
|---|---|---|
| `SITE_URL` | yes | Public https address, e.g. `https://medimirror.in` |
| `POSTGRES_PASSWORD` | yes | Long random password |
| `JWT_SECRET` | yes | From `gen-secrets` |
| `FILE_ENCRYPTION_KEY` | yes | From `gen-secrets`. Uploaded photos are encrypted with it (AES-256-GCM). **Back it up outside the server**: without it, the stored photos cannot be read. |
| `GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_EMAIL` | yes | Shown on `/grievance`; required by the IT Rules, 2021 |
| `OTP_CHANNEL` | yes | `email` in production. `console` prints codes in the log and is refused in production. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | yes | Sends the one-time codes for sign-up, login and password reset. Free option: a Gmail or Zoho mailbox with an app password (`smtp.gmail.com`, port 587). |
| `GOOGLE_CLIENT_ID` | no | Turns on "Continue with Google". See "Google sign-in" below. Without it, the button is hidden. |
| `NOVU_SECRET_KEY`, `NOVU_APPLICATION_IDENTIFIER` | no | Novu notifications (live inbox, email) alongside the built-in ones. The web app needs `NOVU_SECRET_KEY` and `NOVU_INBOX=1` too. See `docs/NOVU.md`. |
| `SUPPORT_EMAIL` | no | Shown on the Support page. Defaults to the grievance officer's email. Messages from the support form are always stored as tickets at `/admin/support`. |
| `ANTHROPIC_API_KEY` | no | Turns on AI answers in Sahayak. Without it, Sahayak answers from the built-in help topics. |
| `VIDEO_BASE_URL` | no | Video visit server; defaults to `https://meet.jit.si`. Self-host Jitsi for production. |

**Codes by email, not SMS.** India requires DLT registration and a paid gateway for SMS, so codes go by email for now. This means:
- **sign-up needs an email address in production**;
- login and password reset by code work only for accounts that have an email address;
- password login always works.

To add SMS later, plug a provider into `services/api/app/otp.py` (`_send`).

**Google sign-in (free).**
1. In https://console.cloud.google.com, open APIs & Services → Credentials and create an OAuth client ID, type "Web application".
2. Add `https://<your site>` under "Authorised JavaScript origins".
3. Put the client ID in `GOOGLE_CLIENT_ID`.

A Google account is never joined to an existing MediMirror account by email. That person logs in with their mobile number.

The full list of API settings, with defaults, is in `services/api/.env.example`. In production the API refuses to
start if a required secret is missing or weak, if the database is SQLite, or if anything is not HTTPS. Check before
you start the stack (this runs the checks with your compose `.env`):

```bash
docker compose build api && docker compose run --rm --no-deps api python -m app.cli check-config
```

## 3. Start
```bash
docker compose up -d --build
docker compose ps          # db, api and web are "healthy"
```
- The API container runs `alembic upgrade head` before it starts, so the database schema is always up to date.
- The web app is built with `API_URL=http://api:8000` and your `SITE_URL`. Change `SITE_URL` → rebuild (`docker compose build web`).
- Only the web app is published (port 3000). The API and the database are reachable only inside the compose network.

## 4. HTTPS
Example `Caddyfile` (Caddy fetches and renews the certificate itself):
```
medimirror.in {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
```
The API trusts `X-Forwarded-For` only from `TRUSTED_PROXIES` (compose sets the Docker network range), so rate limits
and login lockouts see the real client address.

## 5. First admin and verification
```bash
docker compose exec api python -m app.cli create-admin 98XXXXXXXX "Your Name"   # asks for a password (10+ chars)
```
Log in at `/login` with that phone number. Then open `/admin` to approve doctors (check the NMC / state council
registration), medical shops (check the drug licence) and delivery partners (check the ID). Nobody can work until
approved. The `/admin/audit` page shows every approval, suspension, data export and account deletion.

## 6. Daily jobs
`purge` deletes saved and shared skin photos older than `SCAN_RETENTION_DAYS` (default 180), and one-time codes older
than a day. Run it with a daily cron on the host:
```
15 3 * * * cd /srv/medimirror && docker compose exec -T api python -m app.cli purge
```

## 7. Backups
- Database: `docker compose exec -T db pg_dump -U medimirror medimirror | gzip > backup-$(date +%F).sql.gz` daily,
  copied off the server (encrypted, in India).
- Uploads: the `uploads` volume (photos are already encrypted).
- Keys: `FILE_ENCRYPTION_KEY` and `JWT_SECRET`, in a password manager. Test a restore once a month.

## 8. Updating
```bash
git pull && docker compose up -d --build   # migrations run automatically
```
When `apps/web/public/sw.js` changes, change its `VERSION` too (e.g. `mm-v5` → `mm-v6`). Installed apps then show
"A new version is ready – Update" at the bottom, and old caches are removed when the person presses it.
After a model change, run the parity tests first (`packages/core: npm test`, `apps/web: npx playwright test`).

## 9. The phone app
- **Now:** the site is a PWA.
  - **Android, Chrome or Edge:** after the person has opened a second page (or after 30 seconds), a pop-up at the bottom offers "Install". "Not now" hides it for 14 days.
  - **iPhone:** the pop-up shows the "Share → Add to Home Screen" steps.
  - **Offline:** pages already opened still work, and other pages show an offline page. The skin check falls back to the model on the phone. Appointments, prescriptions and photos are never cached.
- **Play Store later:** wrap the same site as a Trusted Web Activity (Bubblewrap, `npx @bubblewrap/cli init
  --manifest https://<site>/manifest.webmanifest`), and publish `/.well-known/assetlinks.json` with the signing key's
  fingerprint. The Play Store's health app rules then apply (health declaration form, privacy policy link).

## 10. Before going live
- `check-config` passes; HTTPS works; `https://<site>/api/health` returns ok.
- The grievance officer's details are real, and they read the inbox.
- Pages `/privacy`, `/terms` and `/grievance` were reviewed by a lawyer (see `docs/COMPLIANCE.md`).
- A backup has been restored once.

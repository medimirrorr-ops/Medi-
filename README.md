# MediMirror

A skin check on the phone plus a rural care network: patients book nearby doctors, doctors send prescriptions that reach
nearby medical shops automatically, shops tick what they have, and local delivery partners bring the medicines home.
Four roles: patient, doctor, medical shop, delivery partner, plus an admin who verifies them. Video visits, visit chat, ratings, an emergency button, and Sahayak, a helper that talks in the chosen language. Every page can be read aloud. Pre-screening guidance and tracking for pigmented skin spots, in 15 Indian languages (English, हिन्दी, राजस्थानी, ਪੰਜਾਬੀ, ગુજરાતી, मराठी, বাংলা, தமிழ், తెలుగు, ಕನ್ನಡ, മലയാളം, ଓଡ଼ିଆ, অসমীয়া, اردو, भोजपुरी). The skin check
runs on the API with the patient's consent for each photo (not stored), and on the phone when offline. Not a diagnosis. Prototype, not a medical device.

| Folder | What | Run |
|---|---|---|
| `apps/web` | Next.js web app: public pages (landing, conditions, `/for/*` role pages, `/doctors` directory), `/app` skin check, portals `/patient`, `/doctor`, `/shop`, `/partner` | `cd apps/web && npm install && npm run dev` → http://localhost:3000 |
| `packages/core` | Shared decision policy + tests (Python↔TS golden parity) | `cd packages/core && npm test` |
| `ml` | HAM10000 training pipeline (the current model was trained on a CPU, on this machine) | see `ml/README.md` |
| `services/api` | Care-network API (accounts, booking, prescriptions, orders, delivery, notifications) + optional cloud inference. The web app proxies `/api` to it (`API_URL`, default http://127.0.0.1:8000) | see below |
| `docs/` | `PLAN_V5.md` (current plan and status), `PLAN_V4.md`, `DEPLOY.md`, `COMPLIANCE.md`, `COMPETITORS.md`, `REGULATORY.md` | |

**Model:** the app loads `ml/artifacts/` (a real training run: the CPU fine-tune `cpu3`, which still fails 1 of 2 safety gates, so the app calls it a preview; see `ml/artifacts/MODEL_CARD.md`) if present, otherwise `ml/out_smoke/` (pipeline test,
meaningless results, and the app shows a warning banner). `npm run dev/build` copies it into `apps/web/public/model`.

**Tests:** `apps/web`: `npm run test:e2e` (builds into `.next-e2e` and uses ports 3100/8100, so a running `npm run dev` and API are not disturbed) (full flow on mobile + desktop, plus browser golden parity);
`packages/core`: `npm test`; `services/api`: `pytest -q`.

## Run the whole thing locally
You need Python 3.11+ and Node 22+. Nothing else (SQLite is used by default, and no API key is needed).

```bash
# 1. API: terminal 1
cd services/api
python -m venv .venv && .venv/Scripts/activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                                # optional for local use: the defaults work
alembic upgrade head                                # creates the database (local runs also create it on start)
python -m app.cli demo                              # optional: DEMO accounts, password demo-pass-123
python -m app.cli create-admin 9000000009 "Admin"   # optional: an admin, to approve doctors/shops/partners
uvicorn app.main:app --port 8000                    # API docs: http://localhost:8000/docs

# 2. Web app: terminal 2
cd apps/web && npm install && npm run dev            # http://localhost:3000
```
**Windows PowerShell** (`&&` does not work in PowerShell 5.1; run one line at a time):
```powershell
# Terminal 1: API
cd services\api
python -m venv .venv
.\.venv\Scripts\Activate.ps1                       # if blocked: Set-ExecutionPolicy -Scope Process Bypass
pip install -r requirements-dev.txt
copy .env.example .env
alembic upgrade head
python -m app.cli demo
python -m app.cli create-admin 9000000009 "Admin"   # asks for a password (10+ characters)
uvicorn app.main:app --port 8000

# Terminal 2: web app
cd apps\web
npm install
npm run dev                                         # port 3000 busy? npm run dev -- -p 3001
```
**Logging in:** password, a one-time code, or Google.
- While developing, `OTP_CHANNEL=console` prints the code in the API log and the page shows it.
- In production, codes go by email (see `docs/DEPLOY.md`).
- "Continue with Google" appears once `GOOGLE_CLIENT_ID` is set.
- The skin check (`/app`) and all portals need a login.

**Testing on a phone (camera):** browsers allow the camera only on HTTPS or localhost.
1. Run `npm run dev:https` in `apps/web`.
2. Open `https://<your PC's IP>:3000` on the phone, on the same Wi-Fi.
3. Add that address to `ALLOWED_ORIGINS` in `services/api/.env`.

Without HTTPS, the "Take photo" button still opens the phone's own camera.

Demo logins after `python -m app.cli demo` (local only; the command refuses to run in production, and running it again resets these passwords):

| Portal | Phone | Password |
|---|---|---|
| Patient | 9000000001 | demo-pass-123 |
| Doctor | 9000000002 (or 9000000003) | demo-pass-123 |
| Medical shop | 9000000004 (or 9000000005) | demo-pass-123 |
| Delivery partner | 9000000006 | demo-pass-123 |
| Admin | 9000000009 | demo-admin-2026 |

New doctors, shops and partners must be verified before they can act: approve them at `/admin`, or with
`python -m app.cli pending` and `python -m app.cli verify <phone>`.

**Sahayak with AI answers (optional):** put `ANTHROPIC_API_KEY=...` in `services/api/.env` and restart the API.
Without a key, Sahayak answers from its built-in help topics in every language.

**Other API commands:** `gen-secrets` (new JWT and encryption keys), `check-config` (production checks),
`purge` (delete shared photos older than `SCAN_RETENTION_DAYS`).

**Install as an app (PWA):** after a second page (or 30 seconds) a pop-up at the bottom offers to install it. On iPhone it shows the "Add to Home Screen" steps. The service worker runs only in a production build (`npm run build && npm start`).

**End-to-end tests** start their own API on a throwaway database (`scripts/e2e-api.mjs`, port 8100) and the built web app on port 3100. `sw-update.spec.ts` briefly rewrites `public/sw.js` and always restores it, so it runs alone after the other tests.

## Production
`docker compose up -d --build` runs Postgres, the API and the web app. Read `docs/DEPLOY.md` first.
Law and guidelines: `docs/COMPLIANCE.md`. How MediMirror compares with other Indian health apps: `docs/COMPETITORS.md`.

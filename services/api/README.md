# MediMirror API

FastAPI + SQLAlchemy 2 + Alembic. SQLite locally, Postgres in production. The web app proxies `/api/*` to it.

## Run
```
pip install -r requirements-dev.txt
cp .env.example .env            # every setting is documented there; the defaults work locally
alembic upgrade head
uvicorn app.main:app --reload --port 8000     # http://localhost:8000/docs (off in production)
pytest -q
```

## Settings
`app/config.py` reads the environment (and `.env`). With `APP_ENV=production` it refuses to start if
`JWT_SECRET` or `FILE_ENCRYPTION_KEY` is missing or weak, if `DATABASE_URL` is SQLite, if the grievance officer is
not set, if cookies are not `Secure`, or if one-time codes would only be printed in the log (`OTP_CHANNEL=console`). `python -m app.cli check-config` runs the same checks.

## Routers
| Prefix | File | What |
|---|---|---|
| `/v1/auth` | `routes_auth.py`, `otp.py`, `google_signin.py` | sign up (with consent and a one-time code), log in by password (lockout), by code or with Google, forgot password, log out, log out everywhere, change password, re-consent, export my data, delete my account |
| `/v1/doctors`, `/v1/appointments`, `/v1/scans` | `routes_care.py` | directory, slots, booking (in person / video), shared scans, messages, reviews |
| `/v1/prescriptions`, `/v1/orders`, `/v1/jobs` | `routes_supply.py` | prescriptions → nearby shops → offers → orders → delivery jobs |
| `/v1/admin` | `routes_admin.py` | verification queue, approve / ask for changes / suspend, stats, audit log |
| `/v1/assistant` | `routes_assistant.py` | Sahayak: AI answers when `ANTHROPIC_API_KEY` is set, otherwise help topics; emergency detection |
| `/v1/predict`, `/v1/model` | `main.py`, `inference.py` | optional cloud skin check (consent each time, image never stored) |
| `/v1/legal` | `main.py` | grievance officer, consent version, retention |
| `/v1/support`, `/v1/stats` | `routes_site.py` | support form → tickets (admin replies at `/v1/admin/support`), live counters for the home page |

## Database changes
Edit `app/models.py`, then:
```
alembic revision --autogenerate -m "what changed"
alembic upgrade head
alembic check        # no drift between models and migrations
```

Migrations so far:
- `0001`: first schema;
- `0002`: codes, tickets, tokens, profile fields;
- `0003`: a cancelled appointment frees its slot (partial unique index on active bookings).

## CLI (`python -m app.cli …`)
`demo`, `pending`, `verify <phone>`, `unverify <phone>`, `create-admin <phone> "<name>"`, `purge`, `gen-secrets`, `check-config`.

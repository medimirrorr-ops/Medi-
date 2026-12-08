"""All settings in one place, read from the environment (and services/api/.env when present).

Every variable is listed with its meaning in services/api/.env.example. In production (APP_ENV=production) the app
refuses to start when a required secret is missing or weak, instead of running insecurely.
"""
from __future__ import annotations

import base64
import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Minimal .env reader (KEY=VALUE lines, # comments). Real environment variables always win."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if v:  # an empty value means "use the default"
            os.environ.setdefault(k, v)


if os.getenv("APP_ENV", "development") != "test":
    _load_dotenv(ROOT / ".env")


def _env(name: str, default: str) -> str:
    """The variable's value, or the default when it is unset or empty."""
    return os.getenv(name) or default


def _list(name: str, default: str) -> list[str]:
    return [x.strip() for x in _env(name, default).split(",") if x.strip()]


def _bool(name: str, default: bool) -> bool:
    return _env(name, "1" if default else "0").strip().lower() in ("1", "true", "yes", "on")


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Settings:
    env: str = field(default_factory=lambda: _env("APP_ENV", "development"))
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL", "sqlite:///./medimirror.db"))
    jwt_secret: str = field(default_factory=lambda: _env("JWT_SECRET", ""))
    file_key_b64: str = field(default_factory=lambda: _env("FILE_ENCRYPTION_KEY", ""))
    cookie_secure: bool = field(default_factory=lambda: _bool("COOKIE_SECURE", False))
    site_url: str = field(default_factory=lambda: _env("SITE_URL", "http://localhost:3000").rstrip("/"))
    allowed_origins: list[str] = field(default_factory=lambda: _list("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:3001"))
    trusted_proxies: list[str] = field(default_factory=lambda: _list("TRUSTED_PROXIES", "127.0.0.1,::1"))
    rate_limit_per_min: int = field(default_factory=lambda: int(_env("RATE_LIMIT_PER_MIN", "120")))
    login_max_attempts: int = field(default_factory=lambda: int(_env("LOGIN_MAX_ATTEMPTS", "5")))
    login_lock_minutes: int = field(default_factory=lambda: int(_env("LOGIN_LOCK_MINUTES", "15")))
    session_days: int = field(default_factory=lambda: int(_env("SESSION_DAYS", "30")))
    upload_dir: str = field(default_factory=lambda: _env("UPLOAD_DIR", "./uploads"))
    scan_retention_days: int = field(default_factory=lambda: int(_env("SCAN_RETENTION_DAYS", "180")))
    video_base_url: str = field(default_factory=lambda: _env("VIDEO_BASE_URL", "https://meet.jit.si").rstrip("/"))
    anthropic_api_key: str = field(default_factory=lambda: _env("ANTHROPIC_API_KEY", ""))
    assistant_model: str = field(default_factory=lambda: _env("ASSISTANT_MODEL", "claude-opus-5-5"))
    assistant_daily_limit: int = field(default_factory=lambda: int(_env("ASSISTANT_DAILY_LIMIT", "60")))
    grievance_name: str = field(default_factory=lambda: _env("GRIEVANCE_OFFICER_NAME", ""))
    grievance_email: str = field(default_factory=lambda: _env("GRIEVANCE_OFFICER_EMAIL", ""))
    support_email: str = field(default_factory=lambda: _env("SUPPORT_EMAIL", ""))
    # Sign-in options. OTP: "console" prints the code to the API log (development only), "email" sends it over SMTP.
    otp_channel: str = field(default_factory=lambda: _env("OTP_CHANNEL", "console"))
    smtp_host: str = field(default_factory=lambda: _env("SMTP_HOST", ""))
    smtp_port: int = field(default_factory=lambda: int(_env("SMTP_PORT", "587")))
    smtp_user: str = field(default_factory=lambda: _env("SMTP_USER", ""))
    smtp_password: str = field(default_factory=lambda: _env("SMTP_PASSWORD", ""))
    smtp_from: str = field(default_factory=lambda: _env("SMTP_FROM", ""))
    google_client_id: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_ID", ""))
    # Novu (notifications in the app inbox, email and, later, SMS/WhatsApp/push), alongside MediMirror's own
    # notifications. Off unless NOVU_SECRET_KEY is set. EU accounts: https://eu.api.novu.co / wss://eu.socket.novu.co
    novu_secret_key: str = field(default_factory=lambda: _env("NOVU_SECRET_KEY", ""))
    novu_app_id: str = field(default_factory=lambda: _env("NOVU_APPLICATION_IDENTIFIER", ""))
    novu_api_url: str = field(default_factory=lambda: _env("NOVU_API_URL", "https://api.novu.co").rstrip("/"))
    novu_socket_url: str = field(default_factory=lambda: _env("NOVU_SOCKET_URL", "wss://socket.novu.co").rstrip("/"))
    novu_workflow: str = field(default_factory=lambda: _env("NOVU_WORKFLOW_ID", "medimirror-notice"))
    novu_send_email: bool = field(default_factory=lambda: _env("NOVU_SEND_EMAIL", "1") == "1")

    @property
    def production(self) -> bool:
        return self.env == "production"

    @property
    def file_key(self) -> bytes | None:
        if not self.file_key_b64:
            return None
        key = base64.b64decode(self.file_key_b64)
        if len(key) != 32:
            raise ConfigError("FILE_ENCRYPTION_KEY must be 32 random bytes, base64-encoded.")
        return key

    def check(self) -> list[str]:
        """Problems that make a production start unsafe. Empty list = OK."""
        p = []
        if len(self.jwt_secret) < 32:
            p.append("JWT_SECRET must be set to at least 32 random characters.")
        if not self.file_key_b64:
            p.append("FILE_ENCRYPTION_KEY must be set (uploads are encrypted at rest).")
        else:
            try:
                self.file_key
            except (ConfigError, ValueError) as e:
                p.append(str(e))
        if self.database_url.startswith("sqlite"):
            p.append("DATABASE_URL must point at PostgreSQL in production.")
        if not self.cookie_secure:
            p.append("COOKIE_SECURE must be 1 (HTTPS only cookies).")
        if not self.site_url.startswith("https://"):
            p.append("SITE_URL must be the public https:// address.")
        if any(o.startswith("http://") for o in self.allowed_origins):
            p.append("ALLOWED_ORIGINS must only contain https:// origins.")
        if not (self.grievance_name and self.grievance_email):
            p.append("GRIEVANCE_OFFICER_NAME and GRIEVANCE_OFFICER_EMAIL are required (IT Rules 2021, DPDP Act 2023).")
        if self.otp_channel == "console":
            p.append("OTP_CHANNEL=console prints codes to the log; use email (SMTP) in production.")
        if self.otp_channel == "email" and not (self.smtp_host and self.smtp_from):
            p.append("OTP_CHANNEL=email needs SMTP_HOST and SMTP_FROM.")
        return p

    @property
    def otp_dev_echo(self) -> bool:
        """Outside production, the API returns the OTP in its response so it can be used without SMS or email."""
        return not self.production and self.otp_channel == "console"


settings = Settings()

if settings.production and (problems := settings.check()):
    raise ConfigError("Refusing to start in production:\n  - " + "\n  - ".join(problems))

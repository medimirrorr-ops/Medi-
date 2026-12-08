import os

os.environ["APP_ENV"] = "test"  # do not read services/api/.env
import tempfile

# Must run before the app is imported (engine, upload dir and rate limit are read at import time).
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_medimirror.db")
os.environ.setdefault("RATE_LIMIT_PER_MIN", "10000")
os.environ.setdefault("UPLOAD_DIR", tempfile.mkdtemp(prefix="mm-uploads-"))
os.environ.setdefault("JWT_SECRET", "test-secret")

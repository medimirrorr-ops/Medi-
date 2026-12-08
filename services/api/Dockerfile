# Build from the repository root:  docker build -f services/api/Dockerfile -t medimirror-api .
FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MODEL_DIR=/srv/model APP_ENV=production UPLOAD_DIR=/data/uploads
COPY services/api/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services/api/alembic.ini ./
COPY services/api/migrations ./migrations
COPY services/api/app ./app
# The trained model (medimirror.onnx + meta.json) for optional cloud analysis.
COPY ml/artifacts/medimirror.onnx ml/artifacts/meta.json ./model/
RUN useradd -r -u 10001 api && mkdir -p /data/uploads && chown -R api /srv /data
USER api
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/health')"
# Apply database migrations, then serve. Secrets come from the environment (see .env.example); the app refuses to
# start in production when one is missing. One worker: rate limits live in memory (move them to Redis to scale out).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1"]

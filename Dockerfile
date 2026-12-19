FROM node:20-alpine AS frontend

WORKDIR /app

COPY web/ /app/web/

RUN npm ci && npm run build

FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app/ ./app/
COPY config/ ./config/
COPY scripts/ ./scripts/

# Copy built React app from frontend stage
COPY --from=frontend /app/web/dist /app/web/dist

# Runtime dirs (state/ is persisted via a compose volume; data/ is a local
# gitignored cache and intentionally not baked into the image - prod scans
# online with the static liquid universe).
RUN useradd -m -u 10001 appuser \
    && mkdir -p state/store state/logs data \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8765

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/api/health', timeout=4)" || exit 1

# --workers 1 is required: the APScheduler auto-scan job is in-process and
# would fire once per worker otherwise (duplicate Telegram signals).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8765", "--workers", "1"]
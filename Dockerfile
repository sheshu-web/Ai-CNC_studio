# AI CNC Studio — single-service production image (Render free tier).
# Stage 1 builds the React/Vite frontend; stage 2 runs FastAPI, which
# serves the built frontend same-origin at / and the API at /api.

# ---------- Frontend build ----------
FROM node:20-slim AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---------- Python runtime ----------
FROM python:3.12-slim AS runtime

# System libraries needed by Open CASCADE (CadQuery/OCP) headless + Pillow.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libgl1 \
        libglib2.0-0 \
        libsm6 \
        libxext6 \
        libxrender1 \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MALLOC_ARENA_MAX=2 \
    FRONTEND_DIST=/app/frontend/dist \
    CNC_DATA_DIR=/app/backend/data

WORKDIR /app/backend

# Runtime deps only (no pytest/httpx). CadQuery is installed but imported
# lazily on first CAD use so the service starts within free-tier memory.
COPY backend/requirements-runtime.txt ./requirements-runtime.txt
RUN pip install --no-cache-dir -r requirements-runtime.txt

COPY backend/app ./app
COPY --from=frontend-build /build/frontend/dist /app/frontend/dist

# Writable data dir (Render filesystem is ephemeral: projects/uploads reset
# on redeploy/restart; sample projects are re-seeded automatically).
RUN mkdir -p /app/backend/data/projects /app/backend/data/uploads \
    && useradd --create-home appuser \
    && chown -R appuser:appuser /app
USER appuser

# Render injects $PORT. Single worker keeps memory predictable on free tier.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]

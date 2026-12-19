# ---- Stage 1: build frontend ----
FROM node:20-slim AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ .
RUN npm run build

# ---- Stage 2: backend + static frontend ----
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    libexpat1 libgdal-dev gdal-bin \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Backend deps
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# App code
COPY backend/ ./backend/
COPY ml/ ./ml/
COPY data/ ./data/

# Built frontend (served by FastAPI)
COPY --from=frontend /app/dist ./frontend/dist

# Runtime
ENV DB_PATH=/app/backend/terrawatch.db
ENV PYTHONPATH=/app
WORKDIR /app/backend

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

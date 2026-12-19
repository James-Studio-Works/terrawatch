# TerraWatch

Satellite change-detection demo: draw an area, run land-cover change analysis on sample regions (Amazon, Aral Sea, Dubai, Chennai, Australia, Cauvery), and explore results on an interactive map.

**Stack**
- Frontend: React + Vite + MapLibre GL + Framer Motion
- Backend: FastAPI + Uvicorn + Rasterio + PyTorch (CPU)
- Data: synthetic multi-year GeoTIFFs + U-Net / Siamese models

---

## Quick local run (Docker)

```bash
docker build -t terrawatch .
docker run -p 8000:8000 terrawatch
```

Open **http://localhost:8000**

Frontend and backend run on the **same origin**, so `/api` and WebSocket `/ws` work without extra config.

### Local development (two processes)

```bash
# Terminal 1 – backend
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 – frontend (proxies /api and /ws to :8000)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

Or use the existing `docker-compose.yml` for both services.

---

## Deploy as a live website (from GitHub)

The production Dockerfile builds the frontend and serves everything from one FastAPI process. Any platform that supports Docker + GitHub will work.

### Option A – Render.com (recommended, free tier)

1. Go to [render.com](https://render.com) → **New** → **Web Service**
2. Connect the **James-Studio-Works/terrawatch** GitHub repo
3. Settings:
   - **Runtime**: Docker
   - **Dockerfile Path**: `Dockerfile`
   - **Instance type**: Free (or Starter)
   - **Health check path**: `/api/health`
4. Click **Create Web Service**

When the build finishes you get a public URL like:
`https://terrawatch-xxxx.onrender.com`

(Note: free tier spins down after inactivity; first request may take ~30–60 s.)

### Option B – Railway.app

1. [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub**
2. Select the `terrawatch` repo
3. Railway detects the Dockerfile automatically
4. Set the public port to **8000** if asked
5. Deploy → you get a live URL

### Option C – Fly.io

```bash
fly launch          # follow prompts, choose the Dockerfile
fly deploy
```

---

## API quick check

```bash
curl https://YOUR-URL/api/health
# {"ok":true,"demo_mode":true}
```

---

## Project layout

```
backend/          FastAPI app (AOI, analysis jobs, imagery, exports)
frontend/         React + Vite map UI
ml/               U-Net + Siamese change models + weights
data/samples/     Multi-year GeoTIFFs + labels + catalog
Dockerfile        Production single-service image
docker-compose.yml  Local dual-service development
```

---

Made for demo / portfolio use. Synthetic sample data only.

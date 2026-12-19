import json, os, sqlite3
from pathlib import Path
from typing import Literal
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

DB = os.getenv("DB_PATH", "terrawatch.db")
app = FastAPI(title="TerraWatch")

def query(sql, args=()):
    con = sqlite3.connect(DB)
    with con:
        con.execute("CREATE TABLE IF NOT EXISTS aois(id INTEGER PRIMARY KEY, name TEXT, geom TEXT)")
        rows = con.execute(sql, args).fetchall()
    con.close()
    return rows

class Polygon(BaseModel):
    type: Literal["Polygon"]
    coordinates: list[list[tuple[float, float]]] = Field(min_length=1)

class AOI(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    geometry: Polygon

@app.get("/api/health")
def health():
    return {"ok": True, "demo_mode": True}

@app.post("/api/aoi", status_code=201)
def create(aoi: AOI):
    query("INSERT INTO aois(name, geom) VALUES(?,?)", (aoi.name, aoi.geometry.model_dump_json()))
    return {"saved": aoi.name}

@app.get("/api/aoi")
def list_aois():
    return [{"id": i, "name": n, "geometry": json.loads(g)} for i, n, g in query("SELECT * FROM aois")]

from app.imagery import router as imagery_router
app.include_router(imagery_router)
from app.model_api import router as model_router
app.include_router(model_router)
from app.jobs import router as jobs_router
app.include_router(jobs_router)
from app.extras import router as extras_router
app.include_router(extras_router)

# Production: serve the Vite build so frontend + backend share the same origin
# (required for relative /api and WebSocket /ws paths).
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        # Never intercept API or WebSocket routes
        if full_path.startswith(("api/", "ws/")):
            return {"detail": "Not Found"}
        index = FRONTEND_DIST / "index.html"
        file = FRONTEND_DIST / full_path
        if full_path and file.is_file():
            return FileResponse(file)
        return FileResponse(index)

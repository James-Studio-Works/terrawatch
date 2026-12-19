import asyncio, json, os, sqlite3
from concurrent.futures import ThreadPoolExecutor
from typing import Literal
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, model_validator
from app.model_api import core

DB = os.getenv("DB_PATH", "terrawatch.db")
STAGES = ["Fetching", "Preprocessing", "Classifying", "Detecting change", "Generating report"]
router = APIRouter()
pool = ThreadPoolExecutor(max_workers=1)

def query(sql, args=()):
    con = sqlite3.connect(DB, timeout=10)
    con.row_factory = sqlite3.Row
    with con:
        con.execute("""CREATE TABLE IF NOT EXISTS analyses(id INTEGER PRIMARY KEY, date_a TEXT, date_b TEXT,
            status TEXT, stage INTEGER DEFAULT 0, result TEXT, error TEXT, model_version TEXT DEFAULT 'demo-1')""")
        cur = con.execute(sql, args)
        out = cur.fetchall(), cur.lastrowid
    con.close()
    return out

# jobs cut off by a server restart can never finish
query("UPDATE analyses SET status='failed', error='Server restarted. Run again.' WHERE status IN ('queued','running')")

class Run(BaseModel):
    region: Literal["amazon", "aral", "dubai", "chennai", "australia", "trichy"]
    year_a: int = Field(ge=2018, le=2023)
    year_b: int = Field(ge=2018, le=2023)

    @model_validator(mode="after")
    def ordered(self):
        if self.year_a >= self.year_b:
            raise ValueError("The first year must be earlier than the second")
        return self

def work(job_id, a, b):
    try:
        result = core.detect(a, b, progress=lambda s: query(
            "UPDATE analyses SET status='running', stage=? WHERE id=?", (s, job_id)))
        query("UPDATE analyses SET status='done', result=? WHERE id=?", (json.dumps(result), job_id))
    except Exception as e:  # report any failure to the client
        query("UPDATE analyses SET status='failed', error=? WHERE id=?", (str(e), job_id))

def get(job_id):
    rows, _ = query("SELECT * FROM analyses WHERE id=?", (job_id,))
    if not rows:
        raise HTTPException(404, "Unknown analysis")
    job = dict(rows[0])
    job["result"] = json.loads(job["result"]) if job["result"] else None
    return job

@router.post("/api/analysis/run", status_code=202)
def run(req: Run):
    a, b = f"{req.region}_{req.year_a}", f"{req.region}_{req.year_b}"
    _, job_id = query("INSERT INTO analyses(date_a, date_b, status) VALUES(?,?,'queued')", (a, b))
    pool.submit(work, job_id, a, b)
    return {"id": job_id}

@router.get("/api/analysis/{job_id}")
def status(job_id: int):
    return get(job_id)

@router.websocket("/ws/analysis/{job_id}")
async def progress(ws: WebSocket, job_id: int):
    await ws.accept()
    last = None
    try:
        while True:
            job = get(job_id)
            state = {"status": job["status"], "stage": job["stage"], "error": job["error"], "stages": STAGES}
            if state != last:
                await ws.send_json(state)
                last = state
            if job["status"] in ("done", "failed"):
                break
            await asyncio.sleep(.15)
        await ws.close()
    except HTTPException:
        await ws.close(code=4404)
    except WebSocketDisconnect:
        pass

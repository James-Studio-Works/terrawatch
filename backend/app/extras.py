import csv, io, json, threading, time
from typing import Literal
import numpy as np, rasterio
from fastapi import APIRouter, HTTPException, Response
from PIL import Image, ImageDraw
from pydantic import BaseModel, Field
from rasterio.features import rasterize
from app import jobs
from app.model_api import core

router = APIRouter(prefix="/api")

def db(sql, args=()):
    jobs.query("CREATE TABLE IF NOT EXISTS watches(id INTEGER PRIMARY KEY, region TEXT, days INT, threshold REAL, checked REAL)")
    jobs.query("CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY, watch_id INT, severity TEXT, message TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)")
    return jobs.query(sql, args)

class Watch(BaseModel):
    region: Literal["amazon", "aral", "dubai", "chennai", "australia", "trichy"]
    frequency: Literal["weekly", "monthly"] = "weekly"
    threshold: float = Field(50, gt=0)

def check(wid, region, threshold):
    ha = core.detect(f"{region}_2022", f"{region}_2023")["summary"]["changed_ha"]
    db("UPDATE watches SET checked=? WHERE id=?", (time.time(), wid))
    if ha > threshold:
        db("INSERT INTO alerts(watch_id, severity, message) VALUES(?,?,?)",
           (wid, "high" if ha > 2 * threshold else "medium", f"{region}: {ha:,.0f} ha changed, 2022 to 2023"))

@router.post("/watch", status_code=201)
def watch(w: Watch):
    _, wid = db("INSERT INTO watches(region, days, threshold) VALUES(?,?,?)", (w.region, 7 if w.frequency == "weekly" else 30, w.threshold))
    check(wid, w.region, w.threshold)
    return {"id": wid}

@router.get("/alerts")
def alerts():
    return [dict(r) for r in db("SELECT * FROM alerts ORDER BY id DESC LIMIT 20")[0]]

def scheduler():
    while True:
        time.sleep(3600)
        try:
            for w in db("SELECT * FROM watches")[0]:
                if time.time() - w["checked"] >= w["days"] * 86400:
                    check(w["id"], w["region"], w["threshold"])
        except Exception as e:  # keep the scheduler alive
            print("watch check failed:", e)

threading.Thread(target=scheduler, daemon=True).start()

@router.post("/export/{job_id}")
def export(job_id: int, format: Literal["pdf", "geojson", "csv", "tif"]):
    job = jobs.get(job_id)
    if job["status"] != "done":
        raise HTTPException(409, "Analysis is not finished")
    result = job["result"]
    feats = result["geojson"]["features"]
    out = io.BytesIO()
    if format == "geojson":
        out.write(json.dumps(result["geojson"]).encode())
    elif format == "csv":
        text = io.StringIO()
        w = csv.DictWriter(text, ["from_class", "to_class", "area_ha", "confidence", "date_range"])
        w.writeheader()
        w.writerows(f["properties"] for f in feats)
        out.write(text.getvalue().encode())
    elif format == "tif":
        with rasterio.open(core.SAMPLES / f"{job['date_a']}.tif") as src:
            profile, shape, tf = src.profile, src.shape, src.transform
        # pixel value = from_id * 9 + to_id + 1; 0 means no change
        pairs = [(f["geometry"], core.CLASSES.index(f["properties"]["from_class"]) * 9 + core.CLASSES.index(f["properties"]["to_class"]) + 1) for f in feats]
        band = rasterize(pairs, shape, transform=tf, dtype="uint8") if pairs else np.zeros(shape, "uint8")
        profile.update(count=1, dtype="uint8")
        mem = rasterio.MemoryFile()
        with mem.open(**profile) as dst:
            dst.write(band, 1)
        out.write(mem.read())
    else:
        page = Image.new("RGB", (800, 1100), "white")
        d = ImageDraw.Draw(page)
        x, _ = core.read(job["date_b"])
        snap = Image.fromarray(np.clip(x[[2, 1, 0]].transpose(1, 2, 0) * 850, 0, 255).astype("uint8"))
        page.paste(snap.resize((420, 420)), (40, 90))
        d.text((40, 30), f"TerraWatch report: {job['date_a']} to {job['date_b']}", "black", font_size=24)
        d.text((40, 530), f"{result['summary']['polygons']} change areas, {result['summary']['changed_ha']} ha", "black", font_size=18)
        totals = {}
        for f in feats:
            p = f["properties"]
            key = f"{p['from_class']} to {p['to_class']}"
            totals[key] = totals.get(key, 0) + p["area_ha"]
        for i, (key, ha) in enumerate(sorted(totals.items(), key=lambda t: -t[1])[:12]):
            y = 570 + i * 32
            d.text((40, y), f"{key}: {ha:.0f} ha", "black", font_size=14)
            d.rectangle((360, y, 360 + 380 * ha / max(totals.values()), y + 18), "#0f766e")
        d.text((40, 1030), "Method: U-Net classes + Siamese U-Net change mask, 5 ha minimum. Synthetic demo data.", "black", font_size=14)
        page.save(out, "PDF")
    return Response(out.getvalue(), media_type="application/octet-stream",
                    headers={"Content-Disposition": f"attachment; filename=terrawatch-{job_id}.{format}"})

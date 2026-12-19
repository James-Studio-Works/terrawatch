import io, json
from datetime import date
from pathlib import Path
import httpx, numpy as np, rasterio
from fastapi import APIRouter, HTTPException, Query, Response
from PIL import Image

SAMPLES = Path(__file__).resolve().parents[2] / "data" / "samples"
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"  # free, no key
router = APIRouter(prefix="/api/imagery")

def catalog():
    f = SAMPLES / "catalog.json"
    if not f.exists():
        raise HTTPException(503, "Sample data missing. Run: python data/generate.py")
    return json.loads(f.read_text())

@router.get("/search")
def search(bbox: str, start: date, end: date, cloud: float = Query(20, ge=0, le=100), source: str = "demo"):
    try:
        w, s, e, n = box = [float(v) for v in bbox.split(",")]
        assert w < e and s < n
    except (ValueError, AssertionError):
        raise HTTPException(422, "bbox must be west,south,east,north")
    if start > end:
        raise HTTPException(422, "Start date must be before end date")
    if source == "live":
        body = {"collections": ["sentinel-2-l2a"], "bbox": box, "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z",
                "query": {"eo:cloud_cover": {"lt": cloud}}, "limit": 30}
        try:
            r = httpx.post(STAC, json=body, timeout=20)
            r.raise_for_status()
        except httpx.HTTPError:
            raise HTTPException(502, "Planetary Computer is unreachable. Use demo data.")
        return [{"id": f["id"], "region": "Sentinel-2", "date": f["properties"]["datetime"][:10], "bbox": f["bbox"],
                 "cloud_cover": f["properties"]["eo:cloud_cover"], "source": "live",
                 "preview": f["assets"].get("rendered_preview", {}).get("href")} for f in r.json()["features"]]
    return [{**i, "preview": f"/api/imagery/{i['id']}/preview.png"} for i in catalog()
            if i["bbox"][0] < e and i["bbox"][2] > w and i["bbox"][1] < n and i["bbox"][3] > s
            and str(start) <= i["date"] <= str(end) and i["cloud_cover"] <= cloud]

@router.get("/{item_id}/preview.png")
def preview(item_id: str):
    if item_id not in {i["id"] for i in catalog()}:
        raise HTTPException(404, "Unknown image")
    with rasterio.open(SAMPLES / f"{item_id}.tif") as src:
        rgb = src.read([3, 2, 1])
    out = io.BytesIO()
    Image.fromarray(np.clip(rgb.transpose(1, 2, 0) / 3000 * 255, 0, 255).astype("uint8")).save(out, "PNG")
    return Response(out.getvalue(), media_type="image/png")

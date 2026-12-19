import io, json, sys
from pathlib import Path
import numpy as np
from fastapi import APIRouter, HTTPException, Response
from PIL import Image

sys.path.append(str(Path(__file__).resolve().parents[2]))
from ml import core  # noqa: E402

router = APIRouter(prefix="/api")

@router.get("/model/metrics")
def metrics():
    f = core.WEIGHTS / "metrics.json"
    if not f.exists():
        raise HTTPException(503, "Run: python -m ml.evaluate")
    return json.loads(f.read_text())

@router.get("/stats/{item_id}")
def stats(item_id: str):
    if not (item_id.replace("_", "").isalnum() and (core.SAMPLES / f"{item_id}.tif").exists()):
        raise HTTPException(404, "Unknown image")
    lab = core.classify(core.read(item_id)[0])
    share = np.bincount(lab.ravel(), minlength=9) / lab.size * 100
    return sorted(({"name": n, "pct": round(float(p), 1), "color": c} for n, p, c in zip(core.CLASSES, share, core.COLORS) if p > 0), key=lambda d: -d["pct"])

@router.get("/layers/{item_id}/{layer}.png")
def layer_png(item_id: str, layer: str):
    if not (item_id.replace("_", "").isalnum() and (core.SAMPLES / f"{item_id}.tif").exists()):
        raise HTTPException(404, "Unknown image")
    x, _ = core.read(item_id)
    if layer in ("rgb", "false"):
        img = np.clip(x[[2, 1, 0] if layer == "rgb" else [3, 2, 1]].transpose(1, 2, 0) * 850, 0, 255)
    elif layer == "landcover":
        palette = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in core.COLORS])
        img = palette[core.classify(x)]
    elif layer in (idx := core.indices(x)):
        t = np.clip((idx[layer] + 1) / 2, 0, 1)[..., None]  # purple (-1) to teal (+1)
        img = (1 - t) * np.array([118, 42, 131]) + t * np.array([45, 212, 191])
    else:
        raise HTTPException(404, "Unknown layer")
    out = io.BytesIO()
    Image.fromarray(img.astype("uint8")).save(out, "PNG")
    return Response(out.getvalue(), media_type="image/png")

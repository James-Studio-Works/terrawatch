"""Indices, U-Net / Siamese U-Net, change detection and polygonization."""
from pathlib import Path
import numpy as np, rasterio, torch
from torch import nn
from rasterio.features import shapes
from scipy import ndimage

ROOT = Path(__file__).resolve().parent
SAMPLES, WEIGHTS = ROOT.parent / "data" / "samples", ROOT / "weights"
CLASSES = ["Water", "Forest", "Cropland", "Built-up", "Bare Soil", "Grassland/Shrub", "Wetland", "Snow/Ice", "Burned Area"]
COLORS = ["#2b83ba", "#1a7837", "#e6c229", "#d7191c", "#c2a57a", "#a6d96a", "#5e4fa2", "#f0f9ff", "#4d1f00"]

def read(item):
    with rasterio.open(SAMPLES / f"{item}.tif") as s:
        return s.read().astype("float32") / 10000, s.transform

def indices(x):
    blue, green, red, nir, sw1, sw2 = x
    nd = lambda a, b: (a - b) / (a + b + 1e-6)
    return {"ndvi": nd(nir, red), "ndwi": nd(green, nir), "ndbi": nd(sw1, nir), "nbr": nd(nir, sw2),
            "evi": 2.5 * (nir - red) / (nir + 6 * red - 7.5 * blue + 1)}

def block(i, o):
    return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.GroupNorm(4, o), nn.ReLU(),
                         nn.Conv2d(o, o, 3, padding=1), nn.GroupNorm(4, o), nn.ReLU())

class UNet(nn.Module):
    def __init__(self, out=len(CLASSES), c=16):
        super().__init__()
        self.e1, self.e2, self.e3 = block(6, c), block(c, 2 * c), block(2 * c, 4 * c)
        self.u2, self.d2 = nn.ConvTranspose2d(4 * c, 2 * c, 2, 2), block(4 * c, 2 * c)
        self.u1, self.d1 = nn.ConvTranspose2d(2 * c, c, 2, 2), block(2 * c, c)
        self.head = nn.Conv2d(c, out, 1)
        self.pool = nn.MaxPool2d(2)

    def encode(self, x):
        a = self.e1((x - .15) / .1)
        b = self.e2(self.pool(a))
        return a, b, self.e3(self.pool(b))

    def decode(self, a, b, m):
        y = self.d2(torch.cat([self.u2(m), b], 1))
        return self.head(self.d1(torch.cat([self.u1(y), a], 1)))

    def forward(self, x):
        return self.decode(*self.encode(x))

class Siamese(UNet):
    """Shared encoder; decodes the absolute feature difference into a change logit."""
    def __init__(self):
        super().__init__(out=1)

    def forward(self, x1, x2):
        return self.decode(*[(p - q).abs() for p, q in zip(self.encode(x1), self.encode(x2))])

def load(model, name):
    f = WEIGHTS / name
    if not f.exists():
        raise FileNotFoundError("Weights missing. Run: python -m ml.train")
    model.load_state_dict(torch.load(f, weights_only=True))
    return model.eval()

@torch.no_grad()
def classify(x, with_conf=False):
    p = load(UNet(), "unet.pt")(torch.from_numpy(x)[None]).softmax(1)[0]
    lab = p.argmax(0).numpy().astype("uint8")
    return (lab, p.max(0).values.numpy()) if with_conf else lab

@torch.no_grad()
def change_prob(a, b):
    return load(Siamese(), "siamese.pt")(torch.from_numpy(a)[None], torch.from_numpy(b)[None]).sigmoid()[0, 0].numpy()

def detect(item_a, item_b, mmu_ha=5.0, threshold=.5, progress=lambda stage: None):
    progress(0)  # fetching
    (a, tf), (b, tf_b) = read(item_a), read(item_b)
    progress(1)  # preprocessing
    if a.shape != b.shape or not tf.almost_equals(tf_b):
        raise ValueError("Images are not co-registered. Pick two dates of the same region.")
    progress(2)  # classifying
    if (WEIGHTS / "siamese.pt").exists():
        ca, cb = classify(a), classify(b)
        progress(3)  # detecting change
        prob = change_prob(a, b)
    else:  # real-data mode: post-classification only, confidence = weaker of the two class confidences
        (ca, pa), (cb, pb) = classify(a, True), classify(b, True)
        progress(3)
        prob = np.minimum(pa, pb)
    lat = tf.f + tf.e * a.shape[1] / 2
    px_ha = abs(tf.a * 111320 * np.cos(np.radians(lat)) * tf.e * 110540) / 1e4
    matrix = np.bincount((ca * 9 + cb).ravel(), minlength=81).reshape(9, 9) * px_ha
    features = []
    changed = (prob > threshold) & (ca != cb)
    for code in np.unique((ca * 9 + cb)[changed]):
        mask = ndimage.binary_opening(changed & (ca * 9 + cb == code))
        parts, n = ndimage.label(mask)
        for k in range(1, n + 1):
            part = parts == k
            area = part.sum() * px_ha
            if area < mmu_ha:
                continue
            geom = next(g for g, v in shapes(part.astype("uint8"), mask=part, transform=tf) if v)
            features.append({"type": "Feature", "geometry": geom, "properties": {
                "from_class": CLASSES[code // 9], "to_class": CLASSES[code % 9], "area_ha": round(float(area), 2),
                "confidence": round(float(prob[part].mean()), 3), "date_range": f"{item_a[-4:]}/{item_b[-4:]}"}})
    progress(4)  # report
    summary = {"polygons": len(features), "changed_ha": round(sum(f["properties"]["area_ha"] for f in features), 2)}
    return {"summary": summary, "geojson": {"type": "FeatureCollection", "features": features},
            "classes": CLASSES, "transitions_ha": matrix.round(2).tolist()}

"""Seeded synthetic Sentinel-2-like GeoTIFFs (B2,B3,B4,B8,B11,B12) plus truth labels."""
import json
from pathlib import Path
import numpy as np, rasterio
from rasterio.transform import from_bounds

OUT = Path(__file__).parent / "samples"
YEARS, N = range(2018, 2024), 256
# class id -> reflectance per band
SPEC = {0: [.06,.05,.03,.02,.01,.01], 1: [.03,.05,.03,.35,.15,.07], 2: [.06,.09,.08,.40,.22,.12],
        3: [.15,.16,.18,.22,.28,.24], 4: [.14,.18,.24,.30,.40,.34], 5: [.06,.09,.09,.28,.25,.15],
        8: [.05,.05,.07,.10,.22,.25]}
# id: (name, lon, lat, initial class, secondary class, changed-to class)
REGIONS = {"amazon": ("Amazon deforestation", -63, -9.9, 1, 5, 4), "aral": ("Aral Sea", 59.6, 45, 0, 4, 4),
           "dubai": ("Dubai urban sprawl", 55.2, 25.05, 4, 0, 3), "chennai": ("Chennai coastline", 80.25, 13.05, 2, 5, 3),
           "australia": ("Australian bushfire", 149.9, -36.4, 1, 5, 8),
           "trichy": ("Trichy and the Cauvery", 78.69, 10.83, 2, 5, 3)}

def noise(rng, cells):
    a = np.kron(rng.random((cells, cells)), np.ones((N // cells, N // cells)))
    for axis in (0, 1):
        a = sum(np.roll(a, s, axis) for s in range(-6, 7)) / 13
    return (a - a.min()) / np.ptp(a)

def labels(key, year, base, spread, first, second, target):
    lab = np.where(base > .65, second, first)
    if key == "chennai":
        lab[:, 190:] = 0
    if key == "trichy":  # synthetic river running west to east
        yy, xx = np.mgrid[:N, :N]
        lab[np.abs(yy - (128 + 30 * np.sin(xx / 40) - .18 * (xx - 128))) < 5] = 0
    step = year - 2018
    frac = {2018: 0, 2019: 0, 2020: .45, 2021: .32, 2022: .2, 2023: .12}[year] if key == "australia" else step * .08
    if frac:
        lab[(spread < np.quantile(spread, frac)) & ((lab == first) if key != "dubai" else (lab == 4))] = target
    return lab.astype("uint8")

def main():
    OUT.mkdir(exist_ok=True)
    catalog = []
    for i, (key, (name, lon, lat, first, second, target)) in enumerate(REGIONS.items()):
        rng = np.random.default_rng(i)
        base, spread, texture = noise(rng, 8), noise(rng, 16), noise(rng, 64)
        bbox = [round(v, 4) for v in (lon - .1, lat - .1, lon + .1, lat + .1)]
        tf = from_bounds(*bbox, N, N)
        for year in YEARS:
            lab = labels(key, year, base, spread, first, second, target)
            img = np.zeros((6, N, N))
            for cls, spec in SPEC.items():
                img[:, lab == cls] = np.array(spec)[:, None]
            img = (img * (.85 + .3 * texture) * 10000).astype("uint16")
            for suffix, arr in (("", img), ("_labels", lab[None])):
                with rasterio.open(OUT / f"{key}_{year}{suffix}.tif", "w", driver="GTiff", width=N, height=N, count=len(arr),
                                   dtype=arr.dtype, crs="EPSG:4326", transform=tf, compress="deflate") as dst:
                    dst.write(arr)
            catalog.append({"id": f"{key}_{year}", "region": name, "date": f"{year}-02-15", "bbox": bbox,
                            "cloud_cover": int(rng.integers(0, 30)), "source": "demo"})
    (OUT / "catalog.json").write_text(json.dumps(catalog))

if __name__ == "__main__":
    main()

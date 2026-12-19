"""Train on rows 0-191 of every sample; rows 192-255 are held out for evaluate.py."""
import numpy as np, torch
from torch.nn import functional as F
from ml.core import SAMPLES, WEIGHTS, UNet, Siamese, read
import rasterio

REGIONS, YEARS = ["amazon", "aral", "dubai", "chennai", "australia", "trichy"], range(2018, 2024)

def dataset():
    data = {}
    for r in REGIONS:
        for y in YEARS:
            with rasterio.open(SAMPLES / f"{r}_{y}_labels.tif") as s:
                data[r, y] = torch.from_numpy(read(f"{r}_{y}")[0]), torch.from_numpy(s.read(1).astype("int64"))
    return data

def main(steps=300):
    torch.manual_seed(0)
    rng, data = np.random.default_rng(0), dataset()
    unet, siam = UNet(), Siamese()
    opt = torch.optim.Adam([*unet.parameters(), *siam.parameters()], 5e-3)
    for step in range(steps):
        batch = []
        for _ in range(6):
            r = REGIONS[rng.integers(len(REGIONS))]
            y1, y2 = rng.choice(list(YEARS), 2, replace=False)
            i, j = rng.integers(0, 129), rng.integers(0, 193)
            (a, la), (b, lb) = data[r, y1], data[r, y2]
            c = (..., slice(i, i + 64), slice(j, j + 64))
            batch.append((a[c], b[c], la[c], lb[c]))
        a, b, la, lb = map(torch.stack, zip(*batch))
        loss = F.cross_entropy(unet(torch.cat([a, b])), torch.cat([la, lb])) + \
            F.binary_cross_entropy_with_logits(siam(a, b)[:, 0], (la != lb).float(), pos_weight=torch.tensor(3.0))
        opt.zero_grad(); loss.backward(); opt.step()
        if step % 50 == 0:
            print(step, round(loss.item(), 3), flush=True)
    WEIGHTS.mkdir(exist_ok=True)
    torch.save(unet.state_dict(), WEIGHTS / "unet.pt")
    torch.save(siam.state_dict(), WEIGHTS / "siamese.pt")

if __name__ == "__main__":
    main()

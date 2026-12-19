import json
import numpy as np
from ml.core import WEIGHTS, classify, change_prob
from ml.train import REGIONS, YEARS, dataset

def scores(cm):
    n, tp = cm.sum(), np.diag(cm)
    seen = cm.sum(1) > 0
    union = (cm.sum(0) + cm.sum(1) - tp)[seen]
    pe = (cm.sum(0) * cm.sum(1)).sum() / n**2
    oa = tp.sum() / n
    return {"overall_accuracy": oa, "f1": np.mean(2 * tp[seen] / (union + tp[seen])),
            "iou": np.mean(tp[seen] / union), "kappa": (oa - pe) / (1 - pe)}

def main():
    data, cls, chg = dataset(), np.zeros((9, 9)), np.zeros((2, 2))
    for r in REGIONS:
        for y in YEARS:
            x, lab = (t.numpy()[..., 192:, :] for t in data[r, y])
            np.add.at(cls, (lab, classify(x)), 1)
            if y > 2018:
                x0, lab0 = (t.numpy()[..., 192:, :] for t in data[r, 2018])
                np.add.at(chg, ((lab0 != lab).astype(int), (change_prob(x0, x) > .5).astype(int)), 1)
    out = {"data": "synthetic, spatial hold-out", "classification": scores(cls), "change": scores(chg)}
    (WEIGHTS / "metrics.json").write_text(json.dumps(out, indent=2, default=float))
    print(json.dumps(out, default=float))

if __name__ == "__main__":
    main()

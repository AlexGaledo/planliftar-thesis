"""Step-1 check: draw ground-truth walls (red) and rooms (colours) over 5 selected plans."""
import csv, sys
from pathlib import Path
import cv2, numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from gt import load_gt
root, out = Path(sys.argv[1]), Path(sys.argv[2])
src = next(root.parents[1].glob("CubiCasa5k-*"))
rows = [r for r in csv.DictReader(open(Path(__file__).parent / "manifest.csv")) if r["selected"] == "1"][:5]
tiles = []
rng = np.random.default_rng(1)
for r in rows:
    g = load_gt(root / r["path"].strip("/"), src)
    im = g["image"].copy()
    col = rng.integers(60, 230, (len(g["names"]) + 1, 3)).astype(np.uint8)
    lab = g["rooms"]
    ov = im.copy()
    ov[lab >= 0] = col[lab[lab >= 0]]
    im = cv2.addWeighted(im, 0.5, ov, 0.5, 0)
    im[g["walls"]] = (0, 0, 255)
    s = 640 / max(im.shape[:2])
    im = cv2.resize(im, None, fx=s, fy=s)
    canvas = np.full((660, 640, 3), 255, np.uint8)
    canvas[: im.shape[0], : im.shape[1]] = im
    cv2.putText(canvas, f"{r['id']}  rooms={len(set(np.unique(lab)) - {-1})}", (6, 652), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    tiles.append(canvas)
    print(r["id"], "wall px", int(g["walls"].sum()), "room instances", len(set(np.unique(lab)) - {-1}), sorted(set(g["names"])))
cv2.imwrite(str(out), np.hstack(tiles[:3]) if len(tiles) < 4 else np.vstack([np.hstack(tiles[:3]), np.hstack(tiles[3:] + [np.full_like(tiles[0], 255)])]))

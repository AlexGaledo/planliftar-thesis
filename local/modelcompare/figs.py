"""Best/worst plans picture: ground truth | ours (deployed) | CubiCasa alone, walls red, rooms coloured.

Usage: python figs.py <dataset_root> <runs_dir> <results.csv> <out_dir>
"""
import csv, json, sys
from pathlib import Path
import cv2, numpy as np, pandas as pd
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from gt import load_gt
from metrics import raster_rooms, raster_walls
from score import unscale

root, runs, res, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4]); out.mkdir(parents=True, exist_ok=True)
src = next(root.parents[1].glob("CubiCasa5k-*"))
man = {r["id"]: r for r in csv.DictReader(open(HERE / "manifest.csv"))}
d = pd.read_csv(res)
o = d[(d.system == "ours") & (d.failed == 0)].set_index("id")
o["score"] = (o.room_f1 + o.wall_f1) / 2
order = o.sort_values("score", ascending=False)
pick = [("best", i) for i in order.index[:3]] + [("worst", i) for i in order.index[-3:]]
rng = np.random.default_rng(3)
palette = rng.integers(70, 235, (64, 3)).astype(np.uint8)

def draw(img, rooms, walls, S):
    im = cv2.resize(img, None, fx=S, fy=S)
    ov = im.copy()
    for k, m in enumerate(rooms):
        ov[m] = palette[k % 64]
    im = cv2.addWeighted(im, 0.55, ov, 0.45, 0)
    im[walls] = (0, 0, 255)
    return im

def label(im, t):
    cv2.rectangle(im, (0, 0), (im.shape[1], 22), (255, 255, 255), -1)
    cv2.putText(im, t, (4, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    return im

for tag, pid in pick:
    g = load_gt(root / man[pid]["path"].strip("/"), src)
    r = json.loads((runs / pid / "result.json").read_text())
    img = g["image"]
    S = 520 / max(img.shape[:2])
    shp = img.shape
    gt_rooms = [cv2.resize((g["rooms"] == i).astype(np.uint8), None, fx=S, fy=S, interpolation=cv2.INTER_NEAREST).astype(bool) for i in np.unique(g["rooms"]) if i >= 0]
    gw = cv2.resize(g["walls"].astype(np.uint8), None, fx=S, fy=S, interpolation=cv2.INTER_NEAREST).astype(bool)
    ow = raster_walls(r["ours"]["walls"], shp, S); orr = raster_rooms([x["polygon"] for x in r["ours"]["rooms"]], shp, S)
    cw, cr = unscale(r["cubicasa"]["walls"], r["cubicasa"]["rooms"], r["cubicasa"]["input_scale"])
    cwm = raster_walls(cw, shp, S); crm = raster_rooms(cr, shp, S)
    row = o.loc[pid]
    c = d[(d.system == "cubicasa") & (d.id == pid)].iloc[0]
    tiles = [label(draw(img, gt_rooms, gw, S), f"truth: {len(gt_rooms)} rooms"),
             label(draw(img, orr, ow, S), f"ours: {len(orr)} rooms, roomF1 {row.room_f1:.2f}, wallF1 {row.wall_f1:.2f}"),
             label(draw(img, crm, cwm, S), f"CubiCasa alone: {len(crm)} rooms, roomF1 {c.room_f1:.2f}, wallF1 {c.wall_f1:.2f}")]
    h = max(t.shape[0] for t in tiles)
    tiles = [cv2.copyMakeBorder(t, 0, h - t.shape[0], 0, 520 - t.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255)) for t in tiles]
    cv2.imwrite(str(out / f"{tag}_{pid}.jpg"), np.hstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 80])
    print(tag, pid, round(row.score, 3))

"""Score saved runs against ground truth -> results.csv (one row per plan and system).

Usage: python score.py <dataset_root> <runs_dir> <out_dir>
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from gt import load_gt  # noqa: E402
from metrics import down, raster_rooms, raster_walls, room_scores, scale_for, wall_scores  # noqa: E402

SYSTEMS = ("ours", "mitunet", "cubicasa")


def unscale(walls, rooms, s):
    """Capture-frame coordinates (analysis px) -> full-frame px, like pipeline.to_full_frame."""
    if s == 1:
        return walls, rooms
    f = 1.0 / s
    pt = lambda p: [p[0] * f, p[1] * f]
    w2 = [{**w, "start": pt(w["start"]), "end": pt(w["end"]), "thickness_px": w.get("thickness_px", 4) * f} for w in walls]
    r2 = [[{"x": p["x"] * f, "y": p["y"] * f} for p in poly] for poly in rooms]
    return w2, r2


def main():
    root, runs, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    src = next(root.parents[1].glob("CubiCasa5k-*"))
    rows = []
    sel = [r for r in csv.DictReader(open(HERE / "manifest.csv")) if r["selected"] == "1"]
    for r in sel:
        pid = r["id"]
        f = runs / pid / "result.json"
        if not f.exists():
            continue
        res = json.loads(f.read_text())
        gt = load_gt(root / r["path"].strip("/"), src)
        sc = scale_for(gt["image"].shape)
        gw, gr = down(gt["walls"], sc), down(gt["rooms"], sc)
        base = {"id": pid, "subset": r["subset"], "w": gt["image"].shape[1], "h": gt["image"].shape[0], "gt_rooms_total": len(set(np.unique(gt["rooms"])) - {-1})}
        for system in SYSTEMS:
            row = dict(base, system=system, error=res.get(system + "_error", "") if system != "cubicasa" else res.get("ours_error", ""), seconds=res.get("seconds", ""))
            if system not in res:
                row.update(wall_iou=0, wall_p=0, wall_r=0, wall_f1=0, rooms_pred=0, room_p=0, room_r=0, room_f1=0, count_err=-row["gt_rooms_total"], failed=1)
                rows.append(row)
                continue
            d = res[system]
            if system == "cubicasa":
                walls, polys = unscale(d["walls"], d["rooms"], d["input_scale"])
            else:
                walls, polys = d["walls"], [rm["polygon"] for rm in d["rooms"]]
                acc = d["acceptance"]
                row["accepted"] = int(bool(acc.get("accepted")))
                row["consensus_iou"] = acc.get("consensus_iou", "")
                row["reject_reasons"] = ";".join(acc.get("reject_reasons", []) or [])
            pw = raster_walls(walls, gt["image"].shape, sc)
            row.update(wall_scores(pw, gw))
            row.update(room_scores(raster_rooms(polys, gt["image"].shape, sc), gr, gr.size))
            row["failed"] = 0
            if system == "ours":  # what the user would get: nothing when the barrier rejects
                dw = pw if row["accepted"] else np.zeros_like(pw)
                row["delivered_wall_iou"] = wall_scores(dw, gw)["wall_iou"]
                row["delivered_room_f1"] = row["room_f1"] if row["accepted"] else 0.0
            rows.append(row)
        # raw model-level wall masks (not the vector output)
        for key, system in (("mit_raw", "mitunet_raw"), ("cubi_raw", "cubicasa_raw")):
            p = runs / pid / f"{key}.png"
            if p.exists():
                m = cv2.imread(str(p), 0) > 0
                m = cv2.resize(m.astype(np.uint8), (gw.shape[1], gw.shape[0]), interpolation=cv2.INTER_NEAREST).astype(bool)
                rows.append(dict(base, system=system, failed=0, **wall_scores(m, gw)))
    keys = sorted({k for r in rows for k in r})
    with open(out / "results.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=keys)
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} rows -> {out / 'results.csv'}")


if __name__ == "__main__":
    main()

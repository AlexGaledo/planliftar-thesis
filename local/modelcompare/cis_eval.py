"""Wall-only evaluation on Floor Plan CIS (CC BY 4.0, 500 real-estate plans, Zenodo 10.5281/zenodo.17871079).

Why: the deployed MitUNet weights were trained on a pooled, randomly split CubiCasa5k, so the CubiCasa5k
test split is not held out for them. CIS is not part of that checkpoint's training data (per the MitUNet paper
it is the fine-tuning set of a different checkpoint). CIS has wall masks but no room labels, so walls only.

Usage: python cis_eval.py <cis_dir> <out_dir>      (resumable; scores are written to <out_dir>/cis_results.csv)
"""
from __future__ import annotations

import csv, json, os, sys
from pathlib import Path

import cv2, numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parents[1] / "backend"))
os.environ.setdefault("PLANLIFTAR_WEIGHTS_DIR", str(HERE.parents[1] / "backend" / "weights"))
from metrics import down, raster_walls, scale_for, wall_scores  # noqa: E402
from planliftar_engine import cubicasa, mitunet, pipeline  # noqa: E402

cap: dict = {}
_pred, _inf = cubicasa.predict, mitunet.infer_with_autocrop
cubicasa.predict = lambda *a, **k: cap.__setitem__("pred", _pred(*a, **k)) or cap["pred"]
mitunet.infer_with_autocrop = lambda *a, **k: cap.__setitem__("mit", _inf(*a, **k)) or cap["mit"]


def gt_mask(coco_img, anns, wall_id):
    m = np.zeros((coco_img["height"], coco_img["width"]), np.uint8)
    for a in anns:
        if a["category_id"] != wall_id or not isinstance(a["segmentation"], list):
            continue
        for poly in a["segmentation"]:
            pts = np.array(poly, np.float32).reshape(-1, 2)
            cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 1)
    return m.astype(bool)


def main():
    cis, out = Path(sys.argv[1]), Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    rows = []
    for split in ("train", "valid", "test"):
        d = json.load(open(cis / split / "_annotations.coco.json"))
        wall = next(c["id"] for c in d["categories"] if c["name"] == "wall")
        by = {}
        for a in d["annotations"]:
            by.setdefault(a["image_id"], []).append(a)
        for im in d["images"]:
            f = cis / split / im["file_name"]
            img_bytes = f.read_bytes()
            arr = cv2.imdecode(np.frombuffer(img_bytes, np.uint8), cv2.IMREAD_COLOR)
            gt = gt_mask(im, by.get(im["id"], []), wall)
            sc = scale_for(gt.shape); g = down(gt, sc)
            row = {"id": f"{split}/{im['file_name'][:40]}", "split": split, "w": im["width"], "h": im["height"], "gt_wall_px": int(gt.sum())}
            cap.clear()
            for system, opts in (("ours", {"use_cubicasa": True, "export_rejected": True}), ("mitunet", {"use_cubicasa": False, "export_rejected": True})):
                try:
                    plan = pipeline.run_pipeline(img_bytes, opts)
                    walls = plan["walls"]
                    r = wall_scores(raster_walls(walls, gt.shape, sc), g)
                    r["accepted"] = int(bool(plan["acceptance"].get("accepted")))
                except Exception as e:
                    r = {"wall_iou": 0, "wall_f1": 0, "accepted": 0, "error": type(e).__name__}
                row.update({f"{system}_{k}": v for k, v in r.items()})
            if "mit" in cap:
                prob, _c, (cx0, cy0), _i = cap["mit"]
                m = np.zeros(gt.shape, np.uint8); h, w = prob.shape[:2]
                y1, x1 = min(m.shape[0], cy0 + h), min(m.shape[1], cx0 + w)
                m[cy0:y1, cx0:x1] = prob[: y1 - cy0, : x1 - cx0] > 0.5
                row.update({f"mitunet_raw_{k}": v for k, v in wall_scores(down(m.astype(bool), sc), g).items()})
            if "pred" in cap:
                m = (cap["pred"][0, 21:33].argmax(0) == 2).numpy().astype(np.uint8)
                m = cv2.resize(m, (gt.shape[1], gt.shape[0]), interpolation=cv2.INTER_NEAREST).astype(bool)
                row.update({f"cubicasa_raw_{k}": v for k, v in wall_scores(down(m, sc), g).items()})
            rows.append(row)
            print(len(rows), row["id"], round(row.get("mitunet_raw_wall_iou", -1), 2), round(row.get("cubicasa_raw_wall_iou", -1), 2), flush=True)
    keys = sorted({k for r in rows for k in r})
    with open(out / "cis_results.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=keys); w.writeheader(); w.writerows(rows)


if __name__ == "__main__":
    main()

"""Run the three systems on the manifest's selected plans and save their raw outputs.

  ours       run_pipeline(use_cubicasa=True, export_rejected=True): MitUNet walls + CubiCasa rooms + consensus
  mitunet    run_pipeline(use_cubicasa=False, export_rejected=True): MitUNet alone
  cubicasa   the CubiCasa net's own walls/rooms, captured from the same `ours` run (no consensus)

Usage: python run.py <dataset_root> <runs_dir> [--limit N]   (resumable: finished plans are skipped)
"""
from __future__ import annotations

import csv
import json
import os
import sys
import time
import traceback
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "backend"))
from planliftar_engine import cubicasa, mitunet, pipeline  # noqa: E402

cap: dict = {}
_pred, _post, _inf = cubicasa.predict, cubicasa.postprocess, mitunet.infer_with_autocrop


def _wrap_pred(*a, **k):
    out = _pred(*a, **k)
    cap["pred"] = out
    return out


def _wrap_post(pred, shape):
    sg, rf = _post(pred, shape)
    cap["sg"], cap["rf"] = sg, rf
    return sg, rf


def _wrap_inf(*a, **k):
    out = _inf(*a, **k)
    cap["mit"] = out
    return out


def raw_masks(shape_full, in_scale):
    """Raw model wall masks in the analysis frame -> uint8 arrays (analysis px)."""
    res = {}
    if "mit" in cap:
        prob, _crop, (cx0, cy0), _info = cap["mit"]
        h, w = prob.shape[:2]
        m = np.zeros(cap["frame"], np.uint8)
        y1, x1 = min(m.shape[0], cy0 + h), min(m.shape[1], cx0 + w)
        m[cy0:y1, cx0:x1] = (prob[: y1 - cy0, : x1 - cx0] > 0.5)
        res["mit_raw"] = m
    if "pred" in cap:
        res["cubi_raw"] = (cap["pred"][0, 21:33].argmax(0) == 2).numpy().astype(np.uint8)
    return res


def main():
    root, out = Path(sys.argv[1]), Path(sys.argv[2])
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    out.mkdir(parents=True, exist_ok=True)
    cubicasa.predict, cubicasa.postprocess, mitunet.infer_with_autocrop = _wrap_pred, _wrap_post, _wrap_inf
    rows = [r for r in csv.DictReader(open(HERE / "manifest.csv")) if r["selected"] == "1"]
    if limit:
        rows = rows[:limit]
    for n, r in enumerate(rows, 1):
        pid = r["id"]
        dst = out / pid
        if (dst / "result.json").exists():
            continue
        dst.mkdir(parents=True, exist_ok=True)
        img = (root / r["path"].strip("/") / "F1_original.png").read_bytes()
        res: dict = {"id": pid}
        t0 = time.time()
        arr = cv2.imdecode(np.frombuffer(img, np.uint8), cv2.IMREAD_COLOR)
        cap.clear()
        cap["frame"] = arr.shape[:2]
        try:
            ours = pipeline.run_pipeline(img, {"use_cubicasa": True, "export_rejected": True})
            res["ours"] = {k: ours[k] for k in ("walls", "rooms", "acceptance", "engine", "source")}
        except Exception as e:  # a crash in the deployed path is a result, not a skipped plan
            res["ours_error"] = f"{type(e).__name__}: {e}"
            res["ours_trace"] = traceback.format_exc()[-1200:]
        if "sg" in cap:  # the CubiCasa net finished even if the later stages crashed
            res["cubicasa"] = {"walls": cap["sg"].get("walls", []),
                               "rooms": [r_["polygon"] for r_ in cap["rf"].get("rooms", [])],
                               "input_scale": 1.0}
            if "ours" in res:
                res["cubicasa"]["input_scale"] = res["ours"]["source"]["input_scale"]
        for k, m in raw_masks(arr.shape, 1.0).items():
            cv2.imwrite(str(dst / f"{k}.png"), m * 255)
        cap.clear()
        cap["frame"] = arr.shape[:2]
        try:
            mit = pipeline.run_pipeline(img, {"use_cubicasa": False, "export_rejected": True})
            res["mitunet"] = {k: mit[k] for k in ("walls", "rooms", "acceptance", "engine", "source")}
        except Exception as e:
            res["mitunet_error"] = f"{type(e).__name__}: {e}"
        res["seconds"] = round(time.time() - t0, 1)
        (dst / "result.json").write_text(json.dumps(res))
        print(f"[{n}/{len(rows)}] {pid} {res['seconds']}s {'ERR ' + res.get('ours_error', '')[:60] if 'ours_error' in res else ''}", flush=True)


if __name__ == "__main__":
    os.environ.setdefault("PLANLIFTAR_WEIGHTS_DIR", str(HERE.parents[1] / "backend" / "weights"))
    main()

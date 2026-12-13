"""Metrics, with the thresholds in THRESHOLDS.json (fixed before the first run)."""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment

T = json.loads((Path(__file__).parent / "THRESHOLDS.json").read_text())
MAX_SIDE = 1536  # all scoring happens at this long side or smaller


def scale_for(shape) -> float:
    return min(1.0, MAX_SIDE / max(shape[:2]))


def raster_walls(walls, shape, s) -> np.ndarray:
    """walls: [{start:{x,y}|[x,y], end, thickness|thickness_px}] in original px -> bool mask at scale s."""
    h, w = round(shape[0] * s), round(shape[1] * s)
    m = np.zeros((h, w), np.uint8)
    pt = lambda p: (p["x"], p["y"]) if isinstance(p, dict) else (p[0], p[1])
    for wl in walls:
        (x1, y1), (x2, y2) = pt(wl["start"]), pt(wl["end"])
        t = wl.get("thickness", wl.get("thickness_px", 4)) or 4
        cv2.line(m, (round(x1 * s), round(y1 * s)), (round(x2 * s), round(y2 * s)), 1, max(1, round(t * s)))
    return m.astype(bool)


def raster_rooms(polys, shape, s) -> list[np.ndarray]:
    h, w = round(shape[0] * s), round(shape[1] * s)
    out = []
    for poly in polys:
        pts = np.array([[round(p["x"] * s), round(p["y"] * s)] for p in poly], np.int32)
        if len(pts) < 3:
            continue
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [pts], 1)
        out.append(m.astype(bool))
    return out


def down(mask: np.ndarray, s: float, interp=cv2.INTER_NEAREST):
    if s >= 1.0:
        return mask
    h, w = round(mask.shape[0] * s), round(mask.shape[1] * s)
    return cv2.resize(mask.astype(np.uint8), (w, h), interpolation=interp).astype(mask.dtype)


def wall_scores(pred: np.ndarray, gt: np.ndarray) -> dict:
    inter = np.logical_and(pred, gt).sum()
    union = np.logical_or(pred, gt).sum()
    iou = float(inter / union) if union else (1.0 if not gt.sum() else 0.0)
    d = max(1.0, T["wall_tolerant_fraction_of_long_side"] * max(gt.shape))

    def near(a, b):  # share of a's pixels within d of b
        if not a.sum():
            return 1.0 if not b.sum() else 0.0
        if not b.sum():
            return 0.0
        dist = cv2.distanceTransform((~b).astype(np.uint8), cv2.DIST_L2, 3)
        return float((dist[a] <= d).mean())

    p, r = near(pred, gt), near(gt, pred)
    f1 = 2 * p * r / (p + r) if p + r else 0.0
    return {"wall_iou": iou, "wall_p": p, "wall_r": r, "wall_f1": f1}


def room_scores(pred_masks: list[np.ndarray], gt_label: np.ndarray, area_px: int) -> dict:
    min_a = T["room_min_area_fraction"] * gt_label.size
    gt_masks = [gt_label == i for i in np.unique(gt_label) if i >= 0]
    gt_masks = [m for m in gt_masks if m.sum() >= min_a]
    pred_masks = [m for m in pred_masks if m.sum() >= min_a]
    n_p, n_g = len(pred_masks), len(gt_masks)
    matched, ious = 0, []
    if n_p and n_g:
        M = np.zeros((n_p, n_g))
        for i, p in enumerate(pred_masks):
            for j, g in enumerate(gt_masks):
                u = np.logical_or(p, g).sum()
                M[i, j] = np.logical_and(p, g).sum() / u if u else 0.0
        ri, ci = linear_sum_assignment(-M)
        ious = [M[i, j] for i, j in zip(ri, ci) if M[i, j] >= T["room_match_iou"]]
        matched = len(ious)
    prec = matched / n_p if n_p else (1.0 if not n_g else 0.0)
    rec = matched / n_g if n_g else (1.0 if not n_p else 0.0)
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    return {"rooms_pred": n_p, "rooms_gt": n_g, "rooms_matched": matched, "room_p": prec, "room_r": rec,
            "room_f1": f1, "count_err": n_p - n_g, "room_mean_iou": float(np.mean(ious)) if ious else 0.0}

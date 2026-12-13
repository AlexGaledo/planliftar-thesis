"""Manifest of the CubiCasa5k split files, plus the seeded sample selected for scoring.

Usage: python manifest.py <dataset_root> <n_selected>
Writes manifest.csv (every plan of every split) and prints the counts.
"""
from __future__ import annotations

import csv
import random
import sys
from collections import Counter
from pathlib import Path

import cv2

LICENCE = "CC BY-NC-SA 4.0"
SOURCE = "https://zenodo.org/records/2613548 (cubicasa5k.zip, md5 0ce0b203d1e3c125b51087b219bd23b9)"

root, n = Path(sys.argv[1]), int(sys.argv[2])
rows = []
for split in ("train", "val", "test"):
    for line in (root / f"{split}.txt").read_text().split():
        p = line.strip("/")
        subset, pid = p.split("/")
        rows.append({"id": f"{subset}_{pid}", "split": split, "subset": subset, "path": "/" + p + "/"})
test = [r for r in rows if r["split"] == "test"]
rng = random.Random(0)
chosen = {r["id"] for r in rng.sample(test, min(n, len(test)))}
for r in rows:
    img = cv2.imread(str(root / r["path"].strip("/") / "F1_original.png"), cv2.IMREAD_UNCHANGED) if r["split"] == "test" else None
    r["w"], r["h"] = (img.shape[1], img.shape[0]) if img is not None else ("", "")
    r["selected"] = int(r["id"] in chosen)
    r["licence"], r["source_url"] = LICENCE, SOURCE
with open(Path(__file__).parent / "manifest.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0]))
    w.writeheader()
    w.writerows(rows)
print("split counts:", dict(Counter(r["split"] for r in rows)))
print("test by subset:", dict(Counter(r["subset"] for r in test)))
print("selected:", len(chosen), dict(Counter(r["subset"] for r in rows if r["selected"])))
big = [r for r in test if r["w"] and max(r["w"], r["h"]) > 4096]
print("test plans with a side > 4096 px:", len(big), "| max side:", max(max(r["w"], r["h"]) for r in test))

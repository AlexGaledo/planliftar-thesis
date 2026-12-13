"""Near-duplicate check inside CubiCasa5k: is any test plan almost identical to a train/val plan?

Perceptual dHash (16x16 gradient bits) of F1_scaled.png; Hamming distance <= 12 of 256 bits is flagged.
This only covers duplicates INSIDE the dataset; it says nothing about the MitUNet pool (see COMPARE.md).
Usage: python leakage_dupes.py <dataset_root> <out.csv>
"""
import csv, sys
from pathlib import Path
import cv2, numpy as np

root, out = Path(sys.argv[1]), Path(sys.argv[2])
man = list(csv.DictReader(open(Path(__file__).parent / "manifest.csv")))

def dhash(p):
    im = cv2.imread(str(root / p.strip("/") / "F1_scaled.png"), cv2.IMREAD_GRAYSCALE)
    im = cv2.resize(im, (17, 16), interpolation=cv2.INTER_AREA)
    return (im[:, 1:] > im[:, :-1]).flatten()

H = np.array([dhash(r["path"]) for r in man])
split = np.array([r["split"] for r in man])
t = np.where(split == "test")[0]
o = np.where(split != "test")[0]
rows = []
for i in t:
    d = (H[o] != H[i]).sum(1)
    j = d.argmin()
    rows.append((man[i]["id"], man[o[j]]["id"], man[o[j]]["split"], int(d[j])))
with open(out, "w", newline="") as f:
    w = csv.writer(f); w.writerow(["test_id", "nearest_other_id", "other_split", "hamming_of_256"]); w.writerows(rows)
dist = np.array([r[3] for r in rows])
print("test plans:", len(rows), "| nearest train/val distance: min", dist.min(), "median", int(np.median(dist)))
print("flagged (<=12):", int((dist <= 12).sum()), "| (<=24):", int((dist <= 24).sum()))

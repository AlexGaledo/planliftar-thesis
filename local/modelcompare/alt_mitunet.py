"""Public alternative: the released MitUNet checkpoint 'mitunet_mit_b4_tversky_a6_8784_30E.pth' (aliasstudio/mitunet,
release weights-v1). By its name and the paper's Table 2 it was trained on the regional (CIS) data only, never on
CubiCasa5k, so the CubiCasa5k test split is clean for it. NOT verified beyond the name and paper (the repo does not say).

Raw wall mask only (same autocrop/512 path as the deployed MitUNet). Usage: python alt_mitunet.py <dataset_root> <ckpt> <out.csv>
"""
import csv, sys, os
from pathlib import Path
import cv2, numpy as np, torch
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parents[1] / "backend"))
from gt import load_gt
from metrics import down, scale_for, wall_scores
from planliftar_engine import mitunet
import segmentation_models_pytorch as smp

root, ckpt, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
src = next(root.parents[1].glob("CubiCasa5k-*"))
aux = smp.Segformer(encoder_name="mit_b4", encoder_weights=None)
model = smp.Unet(encoder_name="mit_b4", encoder_weights=None, in_channels=3, classes=1, decoder_attention_type="scse")
model.encoder = aux.encoder
model.load_state_dict(torch.load(ckpt, map_location="cpu", weights_only=True)); model.to("cuda").eval()
rows = []
for r in csv.DictReader(open(HERE / "manifest.csv")):
    if r["selected"] != "1":
        continue
    g = load_gt(root / r["path"].strip("/"), src)
    rgb = cv2.cvtColor(g["image"], cv2.COLOR_BGR2RGB)
    prob, _c, (cx0, cy0), _i = mitunet.infer_with_autocrop(model, rgb, "cuda")
    m = np.zeros(g["walls"].shape, bool); h, w = prob.shape[:2]
    y1, x1 = min(m.shape[0], cy0 + h), min(m.shape[1], cx0 + w)
    m[cy0:y1, cx0:x1] = prob[: y1 - cy0, : x1 - cx0] > 0.5
    s = scale_for(m.shape)
    rows.append(dict(id=r["id"], subset=r["subset"], system="mitunet_cis_only_raw", **wall_scores(down(m, s), down(g["walls"], s))))
with open(out, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print(len(rows), "plans", np.mean([r["wall_iou"] for r in rows]).round(3), np.mean([r["wall_f1"] for r in rows]).round(3))

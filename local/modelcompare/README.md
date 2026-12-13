# modelcompare: reproducible model comparison (phase 1)

Report: `docs/model/COMPARE.md`. Thresholds fixed before the first run: `THRESHOLDS.json`.

Needs: the backend environment (`backend/requirements.txt`), plus `pip install svgpathtools`.
Weights: `backend/weights/` (the engine downloads and hash-checks them) or `PLANLIFTAR_WEIGHTS_DIR`.
Not in the repo (size, licence): the datasets and the raw runs.

```
# data (CC BY-NC-SA 4.0): https://zenodo.org/records/2613548  -> unzip to <data>/cc/cubicasa5k
# CubiCasa code at the pinned commit, for ground-truth parsing: <data>/CubiCasa5k-c344402.../floortrans
# CIS (CC BY 4.0): https://doi.org/10.5281/zenodo.17871079  -> <data>/cis

python manifest.py <data>/cc/cubicasa5k 400          # manifest.csv, counts
python render_gt.py <data>/cc/cubicasa5k out.png     # step-1 check picture
python leakage_dupes.py <data>/cc/cubicasa5k docs/model/leakage_dupes.csv
python run.py   <data>/cc/cubicasa5k <data>/runs      # ours + MitUNet alone + CubiCasa alone (resumable)
python score.py <data>/cc/cubicasa5k <data>/runs <data>/score
python aggregate.py <data>/score/results.csv summary.md docs/model/leakage_dupes.csv
python figs.py  <data>/cc/cubicasa5k <data>/runs <data>/score/results.csv docs/model/img
python cis_eval.py <data>/cis <data>/cis_out          # walls only, clean for both nets
python alt_mitunet.py <data>/cc/cubicasa5k <ckpt> out.csv   # CIS-only MitUNet checkpoint on the test split
```

Run time on an RTX 3050 4 GB: about 21 minutes for the 400 plans, about 35 minutes for CIS.

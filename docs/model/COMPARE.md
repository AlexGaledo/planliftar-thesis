# PlanVisAR model comparison, phase 1

Goal: say, with evidence, which model to fine-tune and for which failure. Nothing was trained or tuned. Nothing paid was used.

Short answer:

1. **Fine-tune MitUNet, not the CubiCasa net.** On the CubiCasa5k test split the CubiCasa net draws better walls (F1 0.94 against 0.84), and the deployed pipeline ends up with no better rooms than the CubiCasa net alone (F1 0.60 against 0.61). The shortfall sits in the MitUNet half: walls that miss openings, and rooms merged because of them.
2. **Fix two things that need no training first.** The acceptance barrier does not separate good plans from bad ones (accepts 87 of 98 plans with poor rooms). A crash in wall seal drawing hits 7 of 400 plans.
3. **The existing numbers for MitUNet cannot be trusted on CubiCasa5k.** Its authors pooled all CubiCasa5k plans and split them 80/20 at random, so the official test split is not held out for it. Evidence and the effect size are in section 2.

All plan ids, scores and the code are in the repo. Section 8 lists what was not verified.

## 1. Data

| set | what | size | licence | source |
|---|---|---|---|---|
| CubiCasa5k, test split | rooms, walls, doors from SVG | 400 plans (270 high_quality_architectural, 67 colorful, 63 high_quality) | CC BY-NC-SA 4.0 | [Zenodo 2613548](https://zenodo.org/records/2613548), md5 checked |
| Floor Plan CIS | wall masks (COCO), no rooms | 500 images (372 train, 99 valid, 29 test, all used) | CC BY 4.0 | [Zenodo 17871079](https://doi.org/10.5281/zenodo.17871079), md5 checked |

Counts printed by `manifest.py`: train 4200, val 400, test 400 (as in the CubiCasa paper). The largest test image is 2564 px, so nothing is downscaled by the engine.

Ground truth check: `docs/model/img/gt_check.png` draws ground-truth walls (red) and rooms over 5 plans. Walls and rooms sit on the drawings. Ground truth is parsed with CubiCasa's own `svg_utils.get_polygon` at the pinned commit `c344402`.

I used all 400 test plans. I first planned 100, then used 400 because a 4-plan trial showed the engine takes about 3 s per plan. I looked at the scores of those 4 trial plans to debug the scorer. No threshold changed after that.

## 2. Leakage check (written before any number was read)

What each model was trained on:

| model | training data | held-out test? | source |
|---|---|---|---|
| CubiCasa net, `model_best_val_loss_var.pkl` | CubiCasa5k train split (4200). Best checkpoint picked on val (400) | Yes: the 400 test plans | [CubiCasa5k repo](https://github.com/CubiCasa/CubiCasa5k) README and `train.txt`/`val.txt`/`test.txt` in the dataset |
| MitUNet, `..._a62_..._7666_30E.pth` (ours, deployed) | CubiCasa5k, but **pooled**: "we aggregated available data into a single pool and performed a randomized stratified split ... 80/20 ... seed 42" | **No** | [paper, arXiv 2512.02413](https://arxiv.org/abs/2512.02413), and the same `random_split` in the authors' [notebook](https://github.com/aliasstudio/mitunet/blob/master/notebooks/MitUNet.ipynb) |

Consequences:

- **CubiCasa net: clean on the test split.** One more check, inside the dataset: a perceptual hash finds 3 test plans that are exact or near copies of a train plan (`high_quality_architectural_6081` = `..._1584`, `high_quality_5836` = `colorful_6296`, `high_quality_1506` ~ `high_quality_1742`) and 1 close one (`..._1849` ~ `..._1840`). Full list in `leakage_dupes.csv`. Dropping all 4 changes no result by more than 0.003.
- **MitUNet (deployed): treat all 400 test plans as possibly seen.** About 80% of CubiCasa5k was trained on and the other 20% picked the checkpoint. I cannot name which plans, because the Roboflow copy the authors used needs their API key. So I excluded none and flagged all.
- **Which way the bias points:** a leak helps MitUNet. So any place where the CubiCasa net beats MitUNet on this split is a lower bound on the real gap.
- **Size of the leak effect, measured.** The release has a MitUNet checkpoint, `mitunet_mit_b4_tversky_a6_8784_30E.pth` ([weights-v1](https://github.com/aliasstudio/mitunet/releases/tag/weights-v1)). By its name and the paper's Table 2 it was trained on the regional CIS data only, never on CubiCasa5k (not stated in the repo, so this is inferred). On the CubiCasa5k test split it gets wall F1 0.826 against 0.841 for the deployed one. So the possible leak is worth at most about 0.015 F1, and the difference also contains a domain shift. Table in section 3.
- **A clean set for both nets.** CIS is not in the training data of the deployed MitUNet (the paper uses it only for fine-tuning a different checkpoint) or of the CubiCasa net. Section 4 uses it, walls only.

Licences: CubiCasa5k is CC BY-NC-SA 4.0. The MitUNet weights inherit CC BY-NC 4.0 from CubiCasa5k (repo `docs/research/MODEL_EXPLAINED.md`; the code is MIT). Everything here is research use only. A fine-tune from these weights stays non-commercial.

## 3. Results on the CubiCasa5k test split (400 plans)

Thresholds were fixed in `local/modelcompare/THRESHOLDS.json` before the first run: pixel wall IoU; wall F1 within 0.5% of the long side; rooms matched one to one at IoU 0.5 (class-agnostic); rooms under 0.25% of the image ignored; scoring at 1536 px or smaller. Figures are mean [95% CI, bootstrap of plans]. A plan with no result scores 0.

Systems:

- **ours** = the deployed pipeline: MitUNet walls, CubiCasa rooms and doors, consensus check (`run_pipeline`, with `export_rejected=True` so rejected plans can be scored).
- **CubiCasa alone** = that net's own walls and rooms, taken from the same run, no consensus.
- **MitUNet alone** = `use_cubicasa=False`. In this mode 358 of 400 plans are rejected (`no_rooms`), so it makes no usable plan; it is scored only as a wall segmenter (raw mask, probability above 0.5).

| system | wall IoU | wall F1 | room precision | room recall | room F1 | rooms per plan (true 10.4) |
|---|---|---|---|---|---|---|
| ours (deployed) | 0.529 [0.516, 0.541] | 0.831 [0.814, 0.847] | 0.784 [0.760, 0.809] | 0.509 [0.488, 0.531] | 0.602 [0.580, 0.623] | 6.8 |
| CubiCasa alone | 0.645 [0.635, 0.654] | 0.917 [0.909, 0.923] | 0.634 [0.611, 0.658] | 0.615 [0.589, 0.639] | 0.612 [0.590, 0.635] | 9.6 |
| MitUNet alone, as a pipeline | 0.011 | 0.024 | none made (358/400 rejected) | | 0.017 | 0.1 |
| MitUNet, raw wall mask (deployed weights) | 0.586 [0.577, 0.594] | 0.841 [0.834, 0.848] | | | | |
| CubiCasa net, raw wall mask | 0.700 [0.690, 0.710] | 0.943 [0.937, 0.949] | | | | |
| MitUNet, raw, CIS-only checkpoint (clean here) | 0.550 | 0.826 | | | | |

Raw wall precision and recall: MitUNet 0.938 / 0.770, CubiCasa net 0.933 / 0.959. Same precision; MitUNet misses a fifth of the wall pixels.

Paired tests (Wilcoxon, per plan):

| comparison | mean A | mean B | p |
|---|---|---|---|
| room F1, ours vs CubiCasa alone | 0.602 | 0.612 | 0.88 (no difference) |
| wall F1, ours vs CubiCasa alone | 0.831 | 0.917 | 4e-52 |
| raw wall F1, MitUNet vs CubiCasa net | 0.841 | 0.943 | 4e-58 |

Reading:

- Ours trades recall for precision. It finds fewer rooms (6.8 against 10.4 true) but its rooms match better (mean IoU of matched rooms 0.86 against 0.74). Net room F1 is the same as the CubiCasa net alone.
- The consensus step does not add room accuracy over the CubiCasa net on this data.
- **Why the rooms are missing.** The rooms that ours outputs are the closed regions of the MitUNet walls, not CubiCasa's rooms (the output room count equals the MitUNet region count in all 393 plans that have a result). On 234 of 393 plans MitUNet finds fewer regions than CubiCasa finds rooms. The wall-recall deficit alone does not explain it per plan (rank correlation of MitUNet wall recall with ours-minus-CubiCasa room F1 is -0.01), so the cause is not proven. The likely mechanism, not tested, is rooms staying joined through door and window gaps.
- Hypothesis I tested and rejected: that MitUNet misses thin walls at its 512 px input. Its recall is 0.78, 0.76, 0.77 and 0.77 across the four quartiles of wall thickness (rank correlation -0.02).

By drawing style (ours room F1 / CubiCasa alone room F1): colorful 0.564 / 0.618; high_quality 0.675 / 0.663; high_quality_architectural 0.594 / 0.599.

Time: 3.2 s per plan on average for the three systems together (median 2.0 s, max 34.8 s; RTX 3050 4 GB).

## 4. Held-out check on Floor Plan CIS (walls only, 500 images)

Clean for both nets (section 2). Same metrics. CIS ground truth has door and window openings cut out of the wall masks.

| system | wall IoU | wall F1 | precision | recall |
|---|---|---|---|---|
| MitUNet, raw mask | 0.607 | 0.811 | 0.852 | 0.808 |
| CubiCasa net, raw mask | 0.547 | 0.767 | 0.721 | 0.835 |
| ours (deployed output) | 0.317 | 0.536 | 0.727 | 0.476 |

- MitUNet beats the CubiCasa net here on F1 (p = 0.0005; MitUNet better on 235 images, CubiCasa on 181, by more than 0.05). The ranking flips against section 3. So the deployed choice of MitUNet for walls is defensible only for plans in the CIS style.
- **The deployed output loses a lot after the raw mask.** Ours is 0.54 F1 against 0.81 for the raw MitUNet mask it starts from; on CubiCasa5k the two are about equal (0.83 against 0.84). Ours accepted 85% of CIS plans and crashed on 2. I did not find the cause. The dataset notes say it uses solid fills and hatching for different wall types; whether that matters here was not checked.
- Caveats: CIS images are the Roboflow exports (JPEG, some are crops of the same plan, so the 500 are not independent), and the 99 images in its `valid` and 29 in `test` folders are not special for us.

## 5. Does the consensus barrier accept bad plans or reject good ones?

Fixed definition: a plan is good if wall IoU is at least 0.5 and room F1 is at least 0.5. Scored with `export_rejected=True`.

| | accepted | rejected |
|---|---|---|
| good plans (229) | 228 | 1 (false reject) |
| bad plans (171) | **160 (false accept)** | 11 |

- 98.7% of plans are accepted (388 of 400; 7 crashed, counted as bad and not accepted).
- The consensus score does not track quality: rank correlation with room F1 is 0.11 (n = 393).
- This does not depend on the wall IoU part of the definition. Judged on rooms only (F1 below 0.5), 87 of 98 poor plans are accepted. Judged on walls only (IoU below 0.5), 109 of 117 are accepted.
- Rejected plans give the user nothing, so the delivered scores are close to the table above: wall IoU 0.523, room F1 0.600.

## 6. Failure categories for ours (the 171 not-good plans)

Rules in `aggregate.py`, applied in this order:

| category | plans | what it looks like |
|---|---|---|
| rooms merged or missed (fewer than 60% of the true rooms) | 99 | several rooms come out as one region |
| room outlines off | 53 | right count, boundaries do not overlap enough |
| crash, no result | 7 | `cv2.line` assertion on a zero or oversized wall thickness in the CubiCasa seal step (`_vendor/consensus_lab.py:758`). Plan ids: `high_quality_architectural_` 1242, 1279, 2085, 6355, 6652, 7809, 9543 |
| walls missed (wall recall below 0.6) | 6 | |
| rejected by the barrier | 4 | reasons `no_rooms`, `room_count_implausible`, `low_consensus_with_geometry_anomaly`, `open_polygon` |
| phantom or over-split rooms | 1 | |
| wall noise (precision below 0.6) | 1 | |

Separately, 7 plans have wall precision below 0.6. Two of them (`..._6017`, `..._7715`) have runaway wall thickness (64 px cap) that paints most of the sheet.

Plans for the picture:

| | plan | ours | CubiCasa alone | note |
|---|---|---|---|---|
| best 1 | `high_quality_architectural_2582` | 10 of 10 rooms, room F1 1.00, wall F1 0.90 | 11 rooms, room F1 0.48, wall F1 0.98 | ours beats CubiCasa on rooms (the picture caption counts 18 raw outlines, including tiny ones the score ignores) |
| best 2 | `high_quality_architectural_5886` | 13 of 14 rooms, room F1 0.96, wall F1 0.92 | 9 rooms, room F1 0.52, wall F1 0.93 | |
| best 3 | `high_quality_3106` | 6 of 7 rooms, room F1 0.92, wall F1 0.95 | 7 rooms, room F1 0.86, wall F1 0.99 | |
| worst 1 | `high_quality_architectural_7715` | 0 rooms | 7 rooms, F1 0.13 | hatching-heavy log-house drawing; both fail |
| worst 2 | `colorful_11859` | 1 room (all merged), room F1 0.25 | 9 rooms, F1 0.80 | grey vector plan |
| worst 3 | `high_quality_architectural_6017` | 3 rooms, wall F1 0.22 | 8 rooms, F1 0.80 | diagonal walls, runaway thickness |

Pictures (truth, ours, CubiCasa alone; red = walls, colours = rooms), in `docs/model/img/`:
`best_high_quality_architectural_2582.jpg`, `best_high_quality_architectural_5886.jpg`, `best_high_quality_3106.jpg`, `worst_high_quality_architectural_7715.jpg`, `worst_colorful_11859.jpg`, `worst_high_quality_architectural_6017.jpg`.

## 7. Recommendation for phase 2 (needs the owner's go)

**What to fine-tune: MitUNet.** Reasons, each from a table above:

1. The pipeline takes its walls and its room regions from MitUNet. On the CubiCasa5k test split MitUNet's raw walls miss 23% of wall pixels (recall 0.77, against 0.96 for the CubiCasa net, same precision), and the room regions it makes are 6.8 per plan against 10.4 true.
2. Ours is no better than the CubiCasa net alone on rooms (p = 0.88) and worse on walls. The CubiCasa net is already the stronger wall model on its own style, so fine-tuning it buys least.
3. The leak is small (about 0.015 F1), so this gap is real. Where MitUNet does win is the CIS style (0.81 against 0.77), which is a reason to keep it, not to drop it.

**What to train on and how to judge it:**

- Retrain from the ImageNet start on the **official CubiCasa5k train split (4200)**, validate on val (400), and touch test (400) only once at the end. This also gives an honest baseline; the deployed weights cannot, because they saw the test plans.
- Report on CubiCasa5k test and on CIS (never trained on, walls only), with the same `local/modelcompare` scripts and `THRESHOLDS.json`.
- Aim, written now so it is not chosen later: ours room recall at least 0.62 (CubiCasa alone) with room precision at least 0.75, wall F1 at least 0.90 on CubiCasa5k test, and no drop from 0.81 wall F1 on CIS.
- The label idea to try, **untested**: train on wall masks that are closed across door and window gaps, so regions stay separate. I have no result that says this fixes the merging.

**Do these first, no training needed:**

1. Fix the 7/400 crash (clamp the wall thickness before `cv2.line`; the engine file is `backend/planliftar_engine/_vendor/consensus_lab.py:758`). It is a 1.75% hard failure for the user.
2. Replace or recalibrate the barrier. Today it is nearly always yes and its score is uncorrelated with quality, so it guards nothing.
3. Investigate the wall loss after the raw mask on CIS (0.81 to 0.54 F1). Fine-tuning the segmenter will not fix a loss that happens later.

**Not recommended now:** fine-tuning the CubiCasa net, or adding a third model. I found no public model I could verify for weights and licence (see 8).

Cost: nothing paid so far. Training MitUNet-b4 at 512 px on 4200 plans fits a free Kaggle GPU in principle (the authors trained on a 16 GB card). I did not test it on the 4 GB local card; run time is an estimate to confirm in phase 2.

## 8. What was not verified

- **Which plans MitUNet saw.** Inferred from the paper and notebook; the Roboflow copy was not accessible. All 400 test plans are flagged.
- **That the CIS-only checkpoint never saw CubiCasa5k.** Inferred from the file name and Table 2 of the paper.
- **That the CubiCasa checkpoint was trained exactly on the released `train.txt`.** I trust the authors' statement; the near-duplicate hash check only covers copies inside the dataset.
- **Label definitions.** MitUNet's training masks (Roboflow) may define walls differently from CubiCasa's SVG walls (for example around openings). Part of its 0.77 recall may be that, not model quality. Raw IoU values around 0.6 for both nets are low for the same reason. Rankings are more reliable than absolute levels.
- **Room metric.** Room matching is class-agnostic, at IoU 0.5, on rasters at 1536 px. Room type accuracy was not scored.
- **Public alternatives.** Not run. Candidates I did look up: RoomFormer (not looked up) and [DeepFloorplan](https://github.com/zlzeng/DeepFloorplan) (code is GPL-3.0 per the GitHub API; weights and training-data licence not checked). I did not verify weights or licences for either, so I have not run them. The only extra model I ran is the CIS-only MitUNet checkpoint above.
- **Phone photos and skewed scans.** CubiCasa5k and CIS are scanned or exported plans. No photo set was scored, and the app's main input is a phone photo. A photo test set is needed before any claim about real use.
- **Fine-tuning itself.** Not done. Whether closed-gap labels, or any training, closes the gaps above is a hypothesis.
- **The reason for the CIS drop (0.81 to 0.54)** and why rooms merge were not traced to a cause.
- **The 7 crashes** were reproduced in the saved results but the fix was not tried.
- **One transient GPU error** occurred when two jobs shared the 4 GB card; the rerun was clean.

## 9. Reproduce

See `local/modelcompare/README.md`. Dataset, weights and raw runs are not committed (licence and size). Per-plan scores are: `results_cubicasa5k_test.csv`, `results_cis.csv`, `results_alt_mitunet_cis_only.csv`, summary in `summary_cubicasa5k_test.md`.

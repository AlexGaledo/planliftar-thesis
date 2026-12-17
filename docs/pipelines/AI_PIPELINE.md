# AI floor-plan pipeline

From a floor-plan photo or scan to the plan JSON the app consumes. This page is
the reference for the inference half of PlanVisAR: what goes in, what comes out,
which file does what, and how to run it.

- Related: [the app and AR pipeline](APP_AR_PIPELINE.md), [HTTP + WebSocket API](../API.md),
  [technical notes](../TECHNICAL_NOTES.md), [production readiness](../prod/READINESS.md).
- Code: `backend/planliftar_engine/` (engine), `backend/server/` (HTTP server),
  `local/` (diagnostic harness), `planliftar-cubicasa/` and
  `planliftar-geometry-v2/` (the original Kaggle notebooks).

## What it does

```mermaid
flowchart TD
  A[photo or scan<br/>PNG, JPEG, WebP] --> B[POST /api/jobs<br/>backend/server/app.py]
  B --> C{validate image<br/>and options}
  C -- bad --> Z[400 / 413 / 415<br/>error JSON]
  C -- ok --> D[job queue<br/>one GPU worker]
  D --> E[decode_image<br/>EXIF rotate, downscale to 4096 px]
  E --> F[MitUNet 512x512<br/>wall probability map]
  F --> G{autocrop<br/>plan under 50% of sheet?}
  G -- yes --> F
  E --> H[CubiCasa5k net<br/>optional hint source]
  H --> I[postprocess<br/>walls, openings, rooms, fixtures]
  F --> J[geometry.build_plan]
  I --> J
  J --> K[hysteresis + micro-gap seal<br/>wall thickness t_med]
  K --> L[CubiCasa seal<br/>clamped raster thickness]
  L --> M[regions and wall runs]
  M --> N[consensus<br/>IoU 0.5 Hungarian match]
  N --> O[watershed split]
  O --> P[acceptance barrier]
  P --> Q{accepted}
  Q -- yes --> R[carve doors<br/>close wall gaps]
  Q -- no --> S[empty geometry<br/>plus reject reasons]
  R --> T[to_full_frame<br/>map back to upload pixels]
  S --> T
  T --> U[(schema 2.0 plan JSON)]
  U --> V[app: scale, 3D, AR, GLB, live map]
```

## Inputs and outputs

### In

| Entry point | Input | Where |
| --- | --- | --- |
| HTTP | `multipart/form-data` with `image` (PNG, JPEG or WebP, at most 15 MB, at most 40 MP, at least 64 px per side) and optional `options` JSON | `backend/server/app.py::create_job` |
| Python | `run_pipeline(image_bytes: bytes, options: PipelineOptions or dict, progress_cb=None) -> dict` | `backend/planliftar_engine/pipeline.py` |
| CLI | `python -m planliftar_engine plan.png -o out.json [--no-cubicasa] [--cpu] [--tta] [--debug]` | `backend/planliftar_engine/__main__.py` |

Options (`PipelineOptions` in `pipeline.py`): `use_cubicasa`, `device`, `mitunet_fp16`,
`mitunet_tta`, `cubicasa_precision`, `cubicasa_max_side` (default 2730),
`max_image_side` (default 4096), `autocrop`, `close_gaps`, `export_rejected`,
`include_debug`, `cfg`. Over HTTP, `backend/server/uploads.py::parse_options`
accepts `use_cubicasa`, `preset` (`fast` = MitUNet only, `full` = both),
`mitunet_tta` and `export_rejected`. Unknown keys are ignored. Wrong types are a 400.

### Out

One plan object, schema 2.0. The fields below are the ones the engine writes
(`backend/planliftar_engine/geometry.py::build_plan`, `pipeline.py::to_full_frame`).

| Field | Type | Meaning |
| --- | --- | --- |
| `schema_version` | `"2.0"` | |
| `source.image_width_px`, `source.image_height_px` | int | size of the full upload after EXIF rotation |
| `source.input_scale` | float | analysis px / full px. `1` when not downscaled. Informational only: clients must not apply it |
| `scale.units` | `"relative_px"` | coordinates are pixels, not metres |
| `scale.user_scale_required` | `true` | one real dimension is needed (see [scaling](#scaling-and-sizing)) |
| `walls[]` | `{id, start:{x,y}, end:{x,y}, thickness (px), between, exterior, generated?, reason?}` | wall runs, in full-image px |
| `rooms[]` | `{id, type?, polygon:[{x,y}], area_px}` | room polygons from MitUNet regions, optionally named from CubiCasa |
| `fixtures[]` | `{id, type: door|window, position:{x,y}, scale:{width,depth,height}, rotation_degrees}` | openings from CubiCasa |
| `acceptance.accepted` | bool | the barrier's verdict |
| `acceptance.reject_reasons` | string[] | why it said no |
| `acceptance.notes` | string[] | such as `merged_rooms`, `mitunet_only`, `cubicasa_unavailable`, `demo` |
| `acceptance.*` metrics | numbers or null | `rooms_mitunet`, `rooms_cubicasa`, `consensus_iou`, `wall_thickness_px`, `crop_offset`, and others |
| `gap_fill` | object | what gap closure did (added, skipped, tMed, join) |
| `engine` | `{version, device, mode, crop, timings_s, total_s}` | provenance and timing |

A rejected plan is still a successful response. Its `acceptance.accepted` is
`false`, the geometry is empty unless `export_rejected` was set, and the app shows
the reasons instead of a model.

The repo does not contain `sample_response.json`. `app/src/lib/plan/normalize.ts`
names it as the example of the "forked" schema (wall thickness in metres). The
three accepted shapes are documented in that file and in [API.md](../API.md).
Committed examples are `deliverables/livemap/plans/*.json`.

## Stages

1. **Decode.** `pipeline.decode_image` opens the upload, applies EXIF rotation,
   flattens transparency to white paper, and enforces the 40 MP cap. It resizes
   the longest side to `max_image_side` (4096) when the upload is larger.
   Everything after this runs on the possibly smaller analysis image.
2. **Walls.** `mitunet.infer_with_autocrop` runs the 512x512 MitUNet net, resizes
   the probability map back, and re-runs on the plan's bounding box when the plan
   covers less than half the sheet (`mitunet.py::infer_with_autocrop`).
3. **Rooms and openings.** `cubicasa.predict` runs the CubiCasa5k hourglass net
   at up to `cubicasa_max_side` pixels; `cubicasa.postprocess` returns
   `sample_geometry` (walls with `thickness_px`, openings with `width_px`) and
   `rooms_fixtures` (room polygons with `type`, door/window icons). This stage is
   optional. If it fails, the job runs MitUNet-only and the plan notes
   `cubicasa_failed`; if the weights fail, the job fails with
   `weights_unavailable`.
4. **Geometry.** `geometry.build_plan` drives the vendored harness
   `backend/planliftar_engine/_vendor/consensus_lab.py` (a byte-identical copy of
   `local/consensus_lab.py`, enforced by `test_vendored_copies_match_sources`):
   - `stage_hysteresis`: threshold the wall probability map.
   - `stage_seal_thickness`: estimate the median wall thickness `t_med` and close
     micro gaps in the wall mask.
   - `stage_cubicasa_seal`: rasterize CubiCasa walls and opening bars onto a
     labeling copy. Thickness is clamped to 1..32767 because `cv2.line` rejects
     anything else (see [the crash](#known-failure-modes)).
   - `stage_regions_and_walls`: rooms-first regions, then wall runs derived from
     them.
   - `stage_consensus`: match MitUNet room regions against CubiCasa room polygons.
     A pair is a match when its IoU is at least 0.5, assigned by the Hungarian
     algorithm (`min_iou=0.5` is hardcoded in each call in the notebook and the
     harness). The score is matched rooms over the larger room count.
   - `stage_watershed_split`: split one MitUNet region that holds several
     CubiCasa seeds.
   - `stage_acceptance`: the barrier. It returns accepted, reject reasons, and
     metrics such as `consensus_iou`, `rooms_mitunet`, `rooms_cubicasa`.
5. **Export.** `geometry.carve_doors` splits wall runs at doors (windows stay
   wall), then `_vendor/plan_ops.close_wall_gaps` joins near-collinear wall ends.
6. **Map back.** `pipeline.to_full_frame` rescales every pixel-valued field
   (wall points and thickness, room polygons and `area_px`, fixture positions and
   widths, px metrics in `acceptance` and `gap_fill`) by `1 / input_scale`.
   Output coordinates are always full-upload pixels.

## Scaling and sizing

The plan is unitless. The app turns pixels into metres from one reference the
user knows (`app/src/lib/plan/scale.ts`):

```
ppm = reference length in plan px / reference length in metres
```

Two factors exist and are never mixed (`app/src/lib/plan/geometry.ts`):

- `ppm`: plan px per real metre. It is part of the plan-to-local mapping.
- `model_denom`: the 1:N miniature. It is a uniform group scale only.

The size screen (`app/src/features/plan/SizePage.tsx`) offers doors as one-tap
chips (70, 80, 90 cm or 28, 32, 36 in) from `sizing.ts::doorCandidates`. A wall
fallback lets the user tap a wall and type its length. Nothing is preselected: the
user must pick a width or type one before the plan can be sized.

## How to run

### Laptop GPU or CPU (the main path)

```powershell
cd backend
pip install torch --index-url https://download.pytorch.org/whl/cu128   # CPU: .../whl/cpu
pip install -r requirements.txt
python -m planliftar_engine --download-only      # about 470 MB of weights
python run_server.py                            # http://127.0.0.1:8000
python run_server.py --tls                      # phones: https://<lan-ip>:8443
python run_server.py --cpu                      # CPU only, slower
python run_server.py --demo                     # no models: sample plans
```

Measured on the dev laptop (RTX 3050 Laptop 4 GB), warm, from
`pipeline.run_pipeline`'s docstring:

| Mode | Time for the 2730x2048 sample |
| --- | --- |
| MitUNet + CubiCasa, GPU | about 45 to 65 s |
| MitUNet only, GPU | about 4 s (6 s with TTA) |
| MitUNet only, CPU | about 11 s |
| Full, CPU, `cubicasa_max_side=1600` | about 36 s |

The first run adds model loading and hash checks (10 to 60 s), plus the weight
download if `backend/weights/` is empty.

### Kaggle

The original notebooks are `planliftar-cubicasa/planliftar_cubicasa.ipynb` and
`planliftar-geometry-v2/planliftar_geometry_v2.ipynb`, with `kernel-metadata.json`
beside each. They are the source the engine reproduces; the engine exists so the
same pipeline runs locally without Kaggle.

### CLI

```powershell
python -m planliftar_engine plan.png -o out.json
python -m planliftar_engine plan.png --no-cubicasa --cpu --debug
```

### HTTP

```powershell
curl.exe -F "image=@plan.png" -F "options={""preset"":""full""}" http://127.0.0.1:8000/api/jobs
curl.exe http://127.0.0.1:8000/api/jobs/<id>
```

The contract, including status codes, is [docs/API.md](../API.md).

### Tests

```powershell
cd backend
python -m pytest            # 53 tests, no weights needed
python -m pytest -m slow     # + real GPU jobs, needs samples/ and weights/
```

`backend/samples/` and `backend/weights/` are gitignored. The slow GPU test skips
when they are missing.

## Evaluation

Two harnesses exist.

- `local/consensus_lab.py` reproduces the post-inference half of the geometry
  notebook on CPU from cached `.npy` probability maps. With its default pairing it
  reproduces `v9_out.txt` exactly. `local/README.md` explains the fidelity check
  and the findings (why consensus on the sample is 0.07, including the centroid
  filter dropping the two largest real rooms).
- The model comparison lives on branch `model-compare`, not on this branch:
  `docs/model/COMPARE.md`, code in `local/modelcompare/`, per-plan scores in CSV.
  It evaluated all 400 plans of the public CubiCasa5k test split plus the
  Floor Plan CIS set.

The comparison's main results, as reported on `model-compare` (not re-run here):

| System | Wall F1 | Room F1 | Rooms found (true mean 10.4) |
| --- | --- | --- | --- |
| Ours (deployed) | 0.831 | 0.602 | 6.8 |
| CubiCasa net alone | 0.917 | 0.612 | 9.6 |
| MitUNet alone, as a pipeline | 0.024 | 0.017 | 0.1 (358 of 400 rejected) |
| MitUNet, raw wall mask | 0.841 | | |
| CubiCasa net, raw wall mask | 0.943 | | |

Other reported findings: our two-model consensus is no better than the CubiCasa
net alone on rooms (p = 0.88). The acceptance barrier accepts almost everything
(160 of 171 bad plans), and its score barely tracks quality (rank correlation
0.11). Rooms merged or missed is the largest failure group (99 of 171 bad plans).
MitUNet's authors pooled all CubiCasa5k plans before an 80/20 split, so the test
split is not truly held out for MitUNet (effect estimated at most about 0.015
wall F1). On the CIS set, which neither net saw, MitUNet's raw walls score 0.81
against 0.77 for CubiCasa, but our full pipeline drops to 0.54, cause unknown.
The phase 2 proposal is to fix the barrier and the crash first, then retrain
MitUNet on the official 4200 training plans.

## Known failure modes

| Symptom | Cause | Status |
| --- | --- | --- |
| 400 `bad_input` | empty, corrupt, undecodable, or under 64 px | handled |
| 413 | over 15 MB, over 40 MP, or over the body cap | handled |
| 415 | not PNG/JPEG/WebP by magic bytes | handled |
| 503 | models not loaded, or the queue is full (8 waiting) | handled |
| Job `status: "error"`, `code: "inference_failed"` | model failure after the CPU retry | handled |
| Job `status: "error"`, `code: "weights_unavailable"` | download failed or sha256 mismatch | handled |
| `cv2.line` assertion in the wall-seal step | CubiCasa wall thickness was 0 or above 32767 | fixed on `prod-ready`: `_raster_thickness` clamps it, with a regression test |
| Rooms merged or missed | MitUNet walls miss openings | open (model work) |
| Acceptance barrier accepts bad plans | barrier is near-always yes | open (phase 2) |
| A very large image takes many minutes | analysis runs at 4096 px, CubiCasa at up to 2730 | known: one 4096+ px job took about 13 minutes in a test with a 7-minute limit |
| 3D house is mirrored | `app/src/lib/plan/geometry.ts` mapping, older bug | open, owner decision |

## Limits

- Weights are CC BY-NC (non-commercial). Any use or fine-tune stays non-commercial.
- The CubiCasa5k dataset is CC BY-NC-SA. Neither dataset nor weights are committed.
- Phone photos are not covered by the evaluation sets (CubiCasa5k and CIS are
  scans or exports).
- The acceptance barrier's score does not reliably separate good plans from bad.
- The 4096 px analysis cap keeps coordinates exact for the upload, but detail
  below that cap is lost for very large sheets.

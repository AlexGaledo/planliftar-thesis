# Technical notes

Architecture, decisions, known issues, a glossary, and a quickstart for
contributors. For the detailed pipelines read
[AI_PIPELINE.md](pipelines/AI_PIPELINE.md) and
[APP_AR_PIPELINE.md](pipelines/APP_AR_PIPELINE.md). For the production checklist
read [prod/READINESS.md](prod/READINESS.md).

## Architecture

```mermaid
flowchart LR
  subgraph phone["Android phone (Chrome)"]
    PWA[PlanVisAR PWA<br/>app/]
    AR[AR page<br/>WebXR]
  end
  subgraph laptop["Laptop (Windows, NVIDIA GPU)"]
    SRV[FastAPI server<br/>backend/server]
    HUB[/ws live-map hub/]
    ENG[Inference engine<br/>backend/planliftar_engine]
  end
  subgraph gh["GitHub"]
    PAGES[GitHub Pages<br/>app/dist on main]
    REPO[(repository)]
  end
  PWA -- HTTPS /api --> SRV
  AR -- WSS /ws --> HUB
  SRV --> ENG
  SRV --> HUB
  PWA -. installed once .-> PAGES
  REPO --> PAGES
```

Three deployable pieces:

| Piece | What it is | Where it runs |
| --- | --- | --- |
| `app/` | React 18 + TypeScript PWA (Vite) | phone and laptop browsers, or GitHub Pages |
| `backend/server` | FastAPI + uvicorn: `/api/*`, `/ws` hub, `/cert`, serves `app/dist` | the laptop |
| `backend/planliftar_engine` | torch inference: MitUNet, CubiCasa5k, geometry | the laptop GPU (CPU fallback) |

Supporting trees: `deliverables/livemap/` holds the frozen protocol and the
original prototype pages (`server.py`, `index.html`, `ar.html`, `ar_core.js`,
`plan_ops.js`) that the app ports. `local/` is the CPU diagnostic harness.
`planliftar-cubicasa/` and `planliftar-geometry-v2/` are the original Kaggle
notebooks. `twa/` wraps the deployed PWA as an Android app.

Data lives in IndexedDB in the browser (`app/src/lib/db/db.ts`). The server keeps
jobs in memory only: finished jobs expire after an hour (`--job-ttl`).

## Decisions and why

| Decision | Why | Status |
| --- | --- | --- |
| Inference runs on the laptop GPU, never on the phone | a 4 GB phone cannot hold both nets, and the GPU server keeps one code path | locked for v1; CPU is a dev fallback |
| Android only, iOS deferred | the v1 plan is final (2026-08-29); WebXR AR is Chrome on Android | locked |
| GitHub Pages hosts the public app | free HTTPS, a stable URL, and the TWA wrapper needs a hosted PWA | locked |
| The user gives one reference dimension | the plan is unitless; one known length defines `ppm` for everything | locked |
| Two scale factors stay separate: `ppm` and `model_denom` | mixing them drags the live-map dot toward the plan centre | documented in `app/src/lib/plan/geometry.ts` |
| The live-map protocol is frozen | three clients (app phone, app viewer, Unity `PoseStreamer.cs`) speak it | `deliverables/livemap/PROTOCOL.md` |
| No accounts or tokens in the MVP | local network trust; the server still checks Host and Origin | documented risk in `backend/README.md` and [readiness](prod/READINESS.md) |
| One GPU worker, bounded queue | 4 GB VRAM and 16 GB RAM hold one pipeline, not two | `backend/server/jobs.py` |
| Service worker updates are prompted, never forced | an update must not swap code under someone mid-AR-walk | `app/vite.config.ts` |
| Room colours are baked as vertex colours | viewer, AR and GLB then share one wall material and one floor material | `app/src/lib/three/roomPaint.ts` |
| The 3D builder is shared by viewer, AR and GLB | one geometry source means the three views cannot disagree | `buildFloorplanGroup.ts` |
| Plan coordinates are always full-upload pixels | the app draws them straight over the source image, also for downscaled analysis | `to_full_frame` in `pipeline.py` |

The reasoning behind the UI direction and the audits is in `docs/audit/` and
`docs/research/`. Those folders are not repeated here.

## Known issues

| Issue | Impact | Where |
| --- | --- | --- |
| 3D and AR house is mirrored left to right | demo would show the bathroom on the wrong side | `app/src/lib/plan/geometry.ts` (~line 62), owner decision pending |
| AR never tried on a real Android phone | unverified WebXR placement, camera, install | no phone available to the agents |
| 3D room labels overlap | readability | `app/src/features/viewer/` |
| First-launch reload can leave the example library empty | a user may think the samples vanished | `app/src/lib/db/samples.ts` |
| Very large image (over 4096 px) can take many minutes | one test job took about 13 minutes against a 7-minute limit | `pipeline.decode_image` caps analysis at 4096 px |
| Acceptance barrier accepts most bad plans | rejected plans give the user nothing, accepted bad plans give wrong geometry | `stage_acceptance`, see `docs/model/COMPARE.md` on branch `model-compare` |
| `/ws` hub has no pairing token | any device on the same LAN can join and send controls | `backend/server/hub.py`, mitigation requires a protocol change |
| No per-job timeout on the server | a stuck inference blocks the single worker | `backend/server/jobs.py` |
| Backend dependencies use version ranges, no lock file | a future pip resolve can pick different versions | `backend/requirements.txt` |
| Learn page is very long on a phone | scroll fatigue | `app/src/features/learn/` |
| Dark mode and imperial units not checked by eye | tests cover them, screens do not | audit notes |
| iOS is not supported | iPhone users get the fallback viewer only | v1 scope |

## Glossary

| Term | Meaning |
| --- | --- |
| **MitUNet** | the wall-segmentation net (SegFormer mit_b4 encoder + Unet decoder). Produces the wall probability map. |
| **CubiCasa5k** | the dataset and hourglass net that predicts rooms, walls, doors and windows. Used as a hint source. |
| **t_med** | median wall thickness in px, estimated from the wall mask. Drives seal kernels and thickness floors. |
| **consensus IoU** | overlap score between a MitUNet room region and a CubiCasa room polygon. |
| **Hungarian match** | optimal one-to-one assignment between regions and rooms. A pair counts when IoU is at least 0.5. |
| **acceptance barrier** | the check that decides whether a plan is good enough to return geometry for. |
| **autocrop** | second MitUNet pass on the plan's bounding box when the plan covers less than half the sheet. |
| **watershed split** | splitting one MitUNet region that holds several CubiCasa room seeds. |
| **gap closure** | joining near-collinear wall ends (`plan_ops.py`, `gapClosure.ts`). |
| **schema 2.0** | the plan JSON shape: `{x,y}` points, px thickness, px coordinates. |
| **ppm** | plan pixels per real metre. Set from one reference dimension. |
| **model_denom** | the 1:N miniature factor (1:50 tabletop). A group scale only. |
| **hub** | the WebSocket relay between the phone and the live-map viewer. |
| **phone / viewer** | hub roles. The phone runs AR and is the authority; the viewer is the laptop map and control panel. |
| **PWA** | installable web app with a service worker and offline cache. |
| **TWA** | Trusted Web Activity: the Android wrapper in `twa/`. |
| **WebXR / hit-test / anchor** | the browser AR API, its surface raycast, and the world-locked pose. |
| **GLB** | binary glTF. The exported 3D model, one unit = one metre. |
| **demo mode** | the in-browser fake API (`demoApi.ts`) and server sample plans (`--demo`). |

## Contributor quickstart

```powershell
git clone https://github.com/AlexGaledo/planliftar-thesis.git
cd planliftar-thesis

# App
cd app
pnpm install
pnpm dev                 # http://localhost:5173
pnpm test; pnpm lint; pnpm typecheck; pnpm build

# Backend (in another shell)
cd backend
pip install torch --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt
python -m planliftar_engine --download-only
python run_server.py --demo        # no GPU needed
python -m pytest
```

Then open `http://127.0.0.1:8000` for the built app, or the Vite server for development.
`python run_server.py --tls` also serves HTTPS for a phone on the same network.

Before you change something:

1. Read the file you are changing, and the matching reference if it is a port
   (`ar.html`, `ar_core.js`, `plan_ops.js`, `consensus_lab.py`).
2. Keep the pairs in sync: `deliverables/livemap/ar_core.js` with
   `app/src/features/ar/arCore.ts`, `plan_ops.js` with `lib/plan` and
   `deliverables/plan_ops.py`, `local/consensus_lab.py` with
   `backend/planliftar_engine/_vendor/consensus_lab.py`.
3. Change `docs/API.md` or `PROTOCOL.md` first if a contract moves, then both
   sides.
4. Work on a branch, open a pull request, and never push the default branch.
   The project rule is in the agent instructions; the short version is that
   `main` redeploys the public app.
5. Run the checks before you say done: app unit, lint, typecheck, build (both
   bases), UI e2e, backend pytest.

Useful reading order for a new contributor: `app/README.md`,
`backend/README.md`, `RUN.md`, then the two pipeline pages.

# PlanVisAR

Turn a picture of a floor plan into a 3D model and walk it at 1:1 in AR on an
Android phone, while a laptop follows you on a live map.

Thesis project by Shiroo (PlanLiftAR renamed to PlanVisAR in November 2026; code
identifiers keep the old name). Android only for v1. The public app is hosted on
GitHub Pages.

## What is in the repo

| Path | What it is |
| --- | --- |
| `app/` | React + TypeScript PWA: plan, 3D viewer, AR, live map, Learn |
| `backend/` | FastAPI server and the local inference engine (MitUNet + CubiCasa5k) |
| `deliverables/livemap/` | the frozen live-map protocol and the original prototype pages |
| `local/` | CPU diagnostic harness for the geometry stage, plus the model comparison on branch `model-compare` |
| `planliftar-cubicasa/`, `planliftar-geometry-v2/` | the original Kaggle notebooks |
| `twa/` | Android Trusted Web Activity wrapper |

## Quickstart

App only, no server (demo mode):

```powershell
cd app
pnpm install
pnpm dev
```

Full demo with the AI server:

```powershell
cd backend
pip install torch --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt
python run_server.py --demo
```

The step-by-step thesis demo, including the phone certificate, is in
[RUN.md](RUN.md).

## Documentation

**Pipelines**

- [AI floor-plan pipeline](docs/pipelines/AI_PIPELINE.md): image in, walls, rooms,
  consensus, output JSON, scaling, failure modes, how to run on GPU, CPU and
  Kaggle, evaluation.
- [App and AR pipeline](docs/pipelines/APP_AR_PIPELINE.md): plan JSON, geometry,
  Three.js, room paint, GLB, AR, live map, PWA and offline.

**Architecture and operations**

- [Technical notes](docs/TECHNICAL_NOTES.md): architecture, decisions, known
  issues, glossary, contributor quickstart.
- [Production readiness](docs/prod/READINESS.md): checklist with evidence,
  known gaps, rollback plan, licences.
- [HTTP + WebSocket API](docs/API.md) and the
  [live-map protocol](deliverables/livemap/PROTOCOL.md).
- [App plan](docs/APP_PLAN.md).

**Subproject guides**

- [App guide](app/README.md) and [backend guide](backend/README.md).
- [Local diagnostic harness](local/README.md).
- [UI/UX audits](docs/audit/) and [research notes](docs/research/).

## Tests

```powershell
cd app;    pnpm test; pnpm lint; pnpm typecheck; pnpm build
cd backend; python -m pytest
```

Counts and what is not covered are in
[production readiness](docs/prod/READINESS.md).

## Licence

The MitUNet and CubiCasa5k model weights are non-commercial (CC BY-NC). The
CubiCasa5k dataset is CC BY-NC-SA 4.0 and is not committed. Textures and fixture
models are CC0. See [readiness](docs/prod/READINESS.md#12-licences).

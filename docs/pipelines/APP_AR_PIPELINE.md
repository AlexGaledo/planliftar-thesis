# App and AR pipeline

From the plan JSON to the screen: the 2D plan, the 3D viewer, the AR walk, the
GLB export, the live map, and the installable offline app. This page is the
reference for the client half of PlanVisAR.

- Related: [the AI pipeline](AI_PIPELINE.md), [HTTP + WebSocket API](../API.md),
  [live-map protocol](../../deliverables/livemap/PROTOCOL.md),
  [technical notes](../TECHNICAL_NOTES.md), [app README](../../app/README.md).
- Code: `app/src/` (React PWA), `deliverables/livemap/` (the frozen protocol and
  the original prototype pages the app ports).

## What it does

```mermaid
flowchart TD
  A[photo, plan file<br/>or bundled sample] --> B[new project pages<br/>/new, /new/job/:jobId]
  B --> C[POST /api/jobs<br/>lib/api]
  C --> D[job polling<br/>TanStack Query]
  D --> E[(RawPlan JSON)]
  A -. import .-> E
  E --> F[normalizePlan + validatePlan<br/>lib/plan/normalize.ts]
  F --> G{gap closure on?<br/>lib/plan/gapClosure.ts}
  G --> H[Plan<br/>px coordinates, px thickness]
  H --> I[one reference dimension<br/>lib/plan/scale.ts -> ppm]
  I --> J[planToLocal<br/>lib/plan/geometry.ts]
  J --> K[buildFloorplanGroup<br/>lib/three]
  K --> L[3D viewer<br/>/3d]
  K --> M[AR session<br/>/ar, WebXR]
  K --> N[GLB export<br/>lib/three/exportGlb.ts]
  M --> O[HubClient<br/>pose + state]
  O --> P[/ws hub/]
  P --> Q[live map viewer<br/>/map]
  Q --> R[control patch]
  R --> M
  E --> S[(IndexedDB<br/>Dexie projects)]
  S --> F
  L --> T[service worker<br/>offline shell]
  T --> S
```

## Inputs and outputs

### In

| Input | Type | Where |
| --- | --- | --- |
| Analysis result | `RawPlan`: `{schema_version?, source?, walls[], rooms?, fixtures?, acceptance?}` in any of three schemas | `lib/plan/types.ts`, `lib/api/types.ts` |
| Plan file | the same JSON, from `/new` import | `features/new-project/NewProjectPage.tsx` |
| Bundled samples | `public/samples/*.json` | `lib/db/samples.ts` |
| One reference length | number in metres or feet, from a door chip, a wall, or the longest side | `features/plan/SizePage.tsx`, `lib/plan/sizing.ts`, `lib/plan/scale.ts` |
| Settings | server URL, hub mode, units, gap closure, demo mode | `stores/settings.ts` (localStorage) |
| Hub messages | JSON over WebSocket | `lib/hub/protocol.ts` |

### Out

| Output | Type | Where |
| --- | --- | --- |
| Normalised plan | `Plan`: points `{x,y}` in plan px, `thickness` px, `height` m | `lib/plan/types.ts`, `normalize.ts` |
| Stored project | `Project`: `{id, name, plan, ppm, scaleReference, wallHeightM, thumbnailSvg, sourceImage?, demo?}` | `lib/db/db.ts` |
| 3D model | `FloorplanModel`: `{group, wallMaterial, wallMaterials, widthM, depthM, fixtures}` | `lib/three/buildFloorplanGroup.ts` |
| GLB file | `Blob` (`model/gltf-binary`), one unit = one metre | `lib/three/exportGlb.ts::planToGlb` |
| Hub stream | pose `{x,y,yaw_deg}`, `state`, `plan`, `diag` | `lib/hub/protocol.ts` |
| Live-map view | dot, heading cone, trail, control panel | `features/livemap/` |

## Stages

### 1. Get a plan

`features/new-project/` uploads an image, polls `GET /api/jobs/{id}` about once a
second, and saves the result as a project when the job is done. `lib/api/index.ts`
picks the real client (`httpApi.ts`) or the in-browser fake (`demoApi.ts`) from the
settings. Both implement `PlanApi` (`lib/api/types.ts`), so pages never know
which is in use. A rejected plan is still stored; the app shows
`acceptance.reject_reasons` instead of a model.

Imports go through the same store. Projects live in IndexedDB (`lib/db/db.ts`,
Dexie), not localStorage, because a project carries the plan JSON and the source
image Blob. `lib/db/hooks.ts` exposes live queries.

### 2. Normalise

`lib/plan/normalize.ts::normalizePlan` converts the three coordinate
conventions the repo uses into one shape:

| Schema | Points | Thickness |
| --- | --- | --- |
| 1.0 | `[x, y]` | `thickness_px` |
| forked | `{x, y}` | `thickness` in metres, needs `metadata.pixel_to_meter_ratio` |
| 2.0 | `{x, y}` | `thickness` in px |

It copies its input, never mutates it, and is idempotent through the
`_plan_ops_normalized` marker. `validatePlan` rejects malformed files and plans
with more than 5000 walls (gap closure refuses those).

### 3. Close gaps (optional)

`lib/plan/gapClosure.ts` is a port of `deliverables/livemap/plan_ops.js`. It joins
near-collinear wall ends. The Settings page has an on/off switch, on by default.
The backend runs the same pass before answering.

### 4. Scale

The plan is unitless. `lib/plan/scale.ts` defines:

```
ppm = reference length in plan px / reference length in metres
```

`lib/plan/sizing.ts::doorCandidates` lists usable doors (de-duplicated, fragments
dropped), and `SizePage` offers 70/80/90 cm chips (28/32/36 in). Nothing is
preselected. The user can also tap a wall and type its length. `ppm` is stored on
the project with its `ScaleReference`.

Two factors are deliberately separate (`lib/plan/geometry.ts`):

- `ppm`: plan px per metre, part of the plan-to-world mapping.
- `model_denom`: the 1:N miniature. A uniform group scale only, never inside the
  mapping, or the live-map dot would drift.

### 5. Build geometry

- `lib/plan/geometry.ts`: bounds, centre, `planToLocal` and `localToPlan`. Plan
  `(px, py)` maps to local `(x, z)` with `z = -(py - centre.y) / ppm`, so plan Y
  down becomes 3D Z. The inverse turns the phone's AR position back into plan px
  for the live map.
- `lib/plan/fixtures.ts`: turns server door/window icons into openings on their
  host wall. It dedupes fragments, snaps to the wall line, merges overlaps, and
  drops openings under 0.3 m.
- `lib/three/wallLayout.ts`: pure box specs for walls, door openings (lintel,
  frame, leaf), window openings (sill, header, glass), and skirting.
- `lib/three/buildFloorplanGroup.ts::buildFloorplanGroup`: the single builder
  shared by viewer, AR and GLB export. Boxes are merged per material, so a wall
  set is one draw call. Room floors and the slab are added when asked.
- `lib/three/roomPaint.ts`: bakes each wall side's room colour as vertex
  colours (inside faces take the room they look into, outside faces lilac
  `#c9b9f5`, wall tops `#7a6bb5`, floors 0.82 of the wall shade). The viewer, AR and
  GLB all show it with one wall material and one floor material.
- `lib/three/surfaceTheme.ts`, `homeTheme.ts`, `kitFixtures.ts`: materials and the
  CC0 textures and door/window models. Appearance is never decided in the
  builder.

### 6. Show it

| Route | Page | What it does |
| --- | --- | --- |
| `/` | `ProjectsPage` | library: open, rename, delete, install banner |
| `/new` | `NewProjectPage` | photo/upload, import, examples |
| `/new/job/:jobId` | `JobProgressPage` | stage and progress, saves on done |
| `/projects/:id` | `PlanPage` | plan over the source image, footprint, downloads |
| `/projects/:id/size` | `SizePage` | door chips or wall fallback |
| `/projects/:id/edit` | `EditPage` | rooms toggle, wall height, one-wall mode |
| `/projects/:id/3d` | `ViewerPage` | orbit viewer, room labels, GLB export |
| `/projects/:id/ar` | `ArPage` | WebXR walk, or the model-viewer fallback |
| `/projects/:id/map`, `/map` | `LiveMapPage`, `MapIndexPage` | live dot and controls |
| `/more`, `/learn`, `/settings` | More, Learn, Settings | docs, credits, configuration |

Routes are lazy (`app/router.tsx`), so three.js and model-viewer load only on the
pages that need them.

### 7. AR session

`features/ar/ArController.ts` is a plain class, not React state, because the XR
frame loop runs 60 to 90 times a second. It is a port of
`deliverables/livemap/ar.html`. `arCore.ts` holds the tested pieces:

- `TrackingMonitor`: is the device really tracking position?
- `SurfaceGate`: is the surface under the reticle good enough to anchor?
- `AnchoredPlacement`: where the placed model's origin is this frame, locked to
  the anchor's full pose (position and yaw, tilt discarded).

The flow is `ready -> aiming -> placed`. While placed, the phone sends poses at
10 Hz to the hub and applies `control` patches from the live map. `ar.html` and
`ar_core.js` stay the reference implementations. Change them together with the
ports.

### 8. Live map

`lib/hub/HubClient.ts` reconnects with backoff and tags the socket with
`{"role":"phone"}` or `{"role":"viewer"}`. `lib/hub/protocol.ts` parses messages
(leniently: unknown becomes `ignored`). `features/livemap/LiveMapPage.tsx` draws the
dot, heading and trail (`MapCanvas.tsx`, `mapDrawing.ts`), and `ControlPanel.tsx`
sends patches (size, miniature, wall height, opacity, rotation, reset). The phone
is the authority: it clamps values and replies with a `state` message.

The hub also caches the phone's `plan` message (at most 2 MB) and replays it to
viewers that join later, so the laptop can follow a plan it does not have in its
own library. `deliverables/livemap/PROTOCOL.md` is frozen.

### 9. PWA and offline

`app/vite.config.ts` configures `vite-plugin-pwa` with `registerType: "prompt"`:
a new version waits for the user, so code never swaps under someone mid-walk.
`app/src/app/UpdateToast.tsx` shows Reload or Later and checks for updates hourly.
`OfflineBadge.tsx` and `hooks/useOnline.ts` show offline state. The Workbox
precache includes the app shell, fonts, sample plans, textures and GLB models, so
3D, AR and export work offline after the first load. `/api/*` and `/ws` are never
answered with the shell.

## How to run and test

```powershell
cd app
pnpm install
pnpm dev                 # http://localhost:5173, proxies /api and /ws to :8000
pnpm test                # vitest: 153 tests
pnpm lint
pnpm typecheck           # tsc -b
pnpm build               # type-check + production build
pnpm build               # with VITE_BASE_PATH=/planliftar-thesis/ for Pages
pnpm e2e:ui              # Playwright UI tests, needs a preview server and Chrome
pnpm e2e                 # against the real backend
```

For `e2e:ui`: build, then `pnpm preview --port 4173 --strictPort` in another
shell (the tests use `E2E_BASE_URL` if set), then run the tests. The UI suite needs
no analysis server: uploads run in demo mode. `CHROME_PATH` points the tests at
Chrome; on non-Windows machines with Playwright's own chromium installed, leave it
unset.

## Known limits

- The 3D house is a mirror image of the floor plan. The cause is the mapping in
  `lib/plan/geometry.ts` (around line 62), and the old `ar.html` does the same. AR
  uses the same model, so it is likely mirrored too. This is an older bug, not
  from the redesign, and it is waiting on the owner's decision.
- Nothing has been tried on a real Android phone in this round. WebXR AR, the
  camera, and PWA install need a phone; the desktop tests only cover the
  fallback.
- 3D room labels can overlap. Known, not fixed.
- Reloading during the very first launch can leave the example library empty.
- Imperial units have unit tests but no by-eye check.
- Dark mode is covered by the design tokens and the audit, not by a fresh eye
  check in this round.
- The live-map hub has no authentication (see [readiness](../prod/READINESS.md)).

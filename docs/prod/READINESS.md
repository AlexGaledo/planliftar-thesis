# Production readiness

Status of the PlanVisAR app and AI server against the production checklist.
Branch `prod-ready`, cut from `redesign-playful` (PR #12). Main is untouched.

Date: 2026-12-18. Machine: Windows 11, Python 3.13, Node 20+, pnpm 11,
RTX 3050 Laptop 4 GB.

Legend: **PASS** verified with evidence, **PARTIAL** some evidence missing,
**KNOWN** documented but not fixed, **N/A** does not apply.

## Summary

| # | Item | Status |
| --- | --- | --- |
| 1 | Clean install and build from scratch (app) | PASS |
| 2 | Clean install and build from scratch (backend) | PARTIAL |
| 3 | Pages build with `VITE_BASE_PATH=/planliftar-thesis/` | PASS |
| 4 | Pinned dependencies | app PASS, backend KNOWN |
| 5 | Env and config documented, names only | PASS |
| 6 | CI runs unit, lint, types and e2e:ui on PRs | PASS (not yet run on GitHub) |
| 7 | Backend error handling and timeouts | PASS for validation and job errors, two KNOWN gaps |
| 8 | Wall-seal crash (7 of 400 plans) | FIXED on this branch, with a test |
| 9 | Health endpoint | PASS |
| 10 | CORS and auth stance for `/ws` | PASS for Host/Origin, KNOWN: no pairing token |
| 11 | Service worker and offline update behaviour | PASS |
| 12 | Licence notes | PASS |
| 13 | Rollback plan for GitHub Pages | PASS |
| 14 | No secrets, weights or datasets committed | PASS |
| 15 | Mirrored 3D geometry | NOT TOUCHED (owner decision) |

Check counts on this branch:

| Check | Result |
| --- | --- |
| App unit tests (vitest) | 153 passed, 19 files |
| App lint (eslint) | 0 problems |
| App types (`tsc -b`) | pass |
| App build, base `/` | pass |
| App build, base `/planliftar-thesis/` | pass |
| App UI e2e (`pnpm e2e:ui`) | 31 passed, 3 skipped by design, 0 failed |
| Backend tests (pytest, no weights) | 53 passed, 2 deselected (GPU slow tests) |

## 1 to 3. Install and build

**App, PASS.** A fresh clone of `redesign-playful` ran
`pnpm install --frozen-lockfile`, `pnpm test` and `pnpm build` with no prior
`node_modules`. On `prod-ready` the same commands were re-run after the docs and
CI changes: 153 unit tests passed, and both builds passed:

```powershell
cd app
pnpm install --frozen-lockfile
pnpm test
pnpm build                                   # base /
$env:VITE_BASE_PATH='/planliftar-thesis/'; pnpm build   # Pages base
```

The Pages base is what `pages.yml` deploys. `vite.config.ts` derives the
manifest `start_url`, `scope`, `id`, icons, router basename and service-worker
fallback from that one value.

**Backend, PARTIAL.** `python -m pytest` passes on the dev machine
(53 passed). A clean virtual environment install was not repeated this round,
because the machine already has torch 2.11.0+cu128 and the requirements
installed. The new CI job installs torch CPU plus `backend/requirements.txt` on
a clean ubuntu runner and runs pytest, so the next CI run gives that evidence.
Until then: not verified.

## 4. Pinned dependencies

- **App, PASS.** `app/pnpm-lock.yaml` is committed (lockfile version 9.0).
  `pages.yml` and the new CI use `pnpm install --frozen-lockfile`.
- **Backend, KNOWN.** `backend/requirements.txt` uses ranges (`fastapi>=0.115`,
  `numpy>=1.26`, and so on). Torch is deliberately not pinned, because the CUDA
  build must match the GPU. There is no pip lock file. A future resolve can pick
  different versions. Fix option: a constraints file generated from the tested
  environment.

## 5. Configuration

Names only, no values. All of these are optional.

| Name | Used by | Purpose |
| --- | --- | --- |
| `VITE_BASE_PATH` | app build | subpath for GitHub Pages (`/planliftar-thesis/`) |
| `VITE_DEV_BACKEND` | app dev server | where `/api` and `/ws` proxy |
| `VITE_DEFAULT_DEMO_MODE` | app build | ship with demo mode on |
| `E2E_BASE_URL` | Playwright | address of the app under test |
| `E2E_HUB` | Playwright | live-map hub for the cross-browser test |
| `CHROME_PATH` | Playwright | Chrome executable, when not the default |
| `PLANLIFTAR_ALLOWED_ORIGINS` | backend | extra CORS origins, comma-separated |
| `PLANLIFTAR_WEIGHTS_DIR` | engine | where the model weights are cached |

The server flags are in `backend/README.md` (`--tls`, `--port`, `--cpu`,
`--demo`, `--allow-origin`, `--allowed-host`, and the rest). No `.env` file is
tracked, and secrets stay out of the repo (see 14).

## 6. CI

Added `.github/workflows/ci.yml`, on pull requests and pushes to main:

- App job: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`
  (new script, `tsc -b`), `pnpm test`, Playwright chromium install,
  `pnpm build`, `pnpm e2e:ui` against a preview server, then a build with
  `VITE_BASE_PATH=/planliftar-thesis/`.
- Backend job: Python 3.13, torch CPU, `pip install -r backend/requirements.txt`,
  `python -m pytest`.

The YAML parses (checked with PyYAML). **It has not run on GitHub yet**: it needs
the branch pushed and a pull request. The `pages.yml` deploy workflow is
unchanged. `playwright.ui.config.ts` now falls back to Playwright's own chromium
when `CHROME_PATH` is unset (non-Windows); the Windows default is unchanged.

## 7. Backend error handling and timeouts

Verified by `backend/tests/test_server.py`:

- Upload validation: missing or empty image 400, corrupt image 400, tiny image
  400, wrong type 415, over 15 MB 413, over 40 MP 413 (decompression bomb),
  bad options 400. Tests: `test_missing_image_is_400`,
  `test_corrupt_and_tiny_images_are_400`, `test_unsupported_types_are_415`,
  `test_default_15mb_limit_is_413`, `test_decompression_bomb_is_413`,
  `test_bad_options_are_400`.
- Queue and TTL: 503 when the queue is full, 404 after the job TTL.
  Tests: `test_queue_full_is_503`, `test_unknown_job_and_ttl_expiry`.
- Job failures return `status: "error"` with a stable `code`
  (`bad_input`, `weights_unavailable`, `inference_failed`, `engine_error`).

Known gaps, not fixed:

- **Large images are slow.** Uploads over 4096 px are analysed at 4096 px, and
  CubiCasa runs at up to 2730 px. One such job took about 13 minutes in a test
  with a 7-minute limit. There is no safe small fix that keeps accuracy.
- **No per-job timeout.** A stuck inference blocks the single GPU worker until
  it finishes. A timeout would need a decision on what to do with a stuck
  worker process.

## 8. Wall-seal crash

`cv2.line` rejects a thickness of 0 or above 32767. A CubiCasa wall can carry a
runaway or zero `thickness_px`, which crashed 7 of 400 plans in the model
comparison (`docs/model/COMPARE.md` section 6, branch `model-compare`).

Fixed in `local/consensus_lab.py` and its byte-identical vendored copy
`backend/planliftar_engine/_vendor/consensus_lab.py`: `_raster_thickness` clamps
to 1..32767 (and replaces NaN). Regression test
`backend/tests/test_engine.py::test_cubicasa_seal_clamps_unusable_wall_thickness`
fails on the old code and passes now. The clamp only changes thicknesses that
were already unusable, so normal plans raster the same.

## 9. Health endpoint

`GET /api/health` returns `ok`, `device`, `engine_version`, `models`, plus
extras (`loading`, `demo`, `queue`, `hub`, `hosted_models`). `ok` is false when
MitUNet failed to load, and new jobs then get 503. Covered by
`test_health` and `docs/API.md`.

## 10. CORS and `/ws` authentication

What exists today (`backend/server/cors.py`, `backend/server/hub.py`):

- **Host allowlist** (DNS rebinding): only localhost, this machine's LAN IPs, on
  the listening ports, plus `--allowed-host` extras. Anything else gets 421, and
  WebSocket upgrades are refused.
- **Origin policy** (CSRF): a browser request with an Origin that is not the
  same origin, an allowed origin, or the local Vite dev server gets 403, and
  WebSocket upgrades are refused.
- **CORS**: only allowed origins are echoed, with the private-network header
  Chrome needs for a public frontend to reach a LAN server.

**Risk.** The `/ws` hub has no pairing token or authentication. Any device on
the same LAN can join as a phone or viewer without a browser, read the live pose
stream and the shared plan, and send control patches to the phone. The browser
checks above stop other websites, not other devices on the network.

**Mitigation, not added.** A token would need a pairing step in the app, a
setting on both phone and viewer, and a hub check. That changes the frozen
protocol's deployment and both clients, so it is not a small safe fix. Use a
trusted network (your own hotspot or home Wi-Fi), not a venue's open network.
`backend/README.md` documents the same stance.

## 11. Service worker and offline

- `vite-plugin-pwa` uses `registerType: "prompt"`. A new version waits; the toast
  offers Reload or Later (`app/src/app/UpdateToast.tsx`), and an update check
  runs hourly.
- `static.py` serves `index.html`, `sw.js`, `registerSW.js` and the manifest as
  `no-cache`, and hashed assets as immutable, so a deploy is noticed.
- Workbox precaches the shell, fonts, samples, textures and GLB models, and
  never answers `/api/*` or `/ws` with the shell.
- The offline e2e test passed in this round: "offline: the shell and library
  reload without a network" (phone and desktop).

## 12. Licences

| Asset | Licence | Note |
| --- | --- | --- |
| MitUNet weights | CC BY-NC | non-commercial use only |
| CubiCasa5k checkpoint | CC BY-NC, via the CubiCasa5k project | non-commercial |
| CubiCasa5k dataset | CC BY-NC-SA 4.0 | not committed |
| Floor Plan CIS dataset | CC BY 4.0 | used for evaluation only |
| Textures and door/window models | CC0 | `app/public/CREDITS.txt` |
| Fonts (Fredoka, Nunito) | SIL Open Font License, per the font packages | self-hosted |
| three.js, React, FastAPI and other libraries | MIT / Apache-2.0 / BSD as their packages state | |

Any redistribution or fine-tune of the weights stays non-commercial.

## 13. Rollback plan for GitHub Pages

The deploy is `pages.yml`, on push to `main` touching `app/`. The previous deploy
stays live if a build fails (the workflow's own comment).

If a bad app version reaches Pages:

1. **Revert on main.** `git revert <bad commit>` on a branch, open a PR, merge.
   This triggers a fresh deploy of the reverted tree. Do not force-push main.
2. **Or redeploy an older run.** In Actions, open an earlier successful
   "Deploy app to GitHub Pages" run and choose "Re-run all jobs". The stored
   artifact is reused (GitHub keeps artifacts for 90 days by default).
3. **Emergency stop.** In Settings > Pages, disable the site or change its
   source. The URL then stops serving the bad build.
4. **Local fallback for a demo.** The laptop server serves `app/dist` itself, so
   the demo can run from the laptop without Pages.

User data is in the browser's IndexedDB, so a Pages rollback does not touch saved
projects. A rollback of the app code could still change how an older schema is
read, so check an important project after a rollback.

## 14. Secrets, weights and datasets

`git ls-files` shows no `.env`, key, certificate, weight file or dataset. The
two tracked `.glb` files are the small CC0 door and window models, not model
weights. `.gitignore` covers `backend/weights/`, `backend/samples/`, `.certs/`,
`*.pem`, `*.key`, datasets (`out/`, `out-cubicasa/`, `reference/`) and local run
outputs.

## 15. Mirrored 3D geometry

Not changed. `app/src/lib/plan/geometry.ts` maps plan Y down to 3D Z, and the
result is a mirror image of the plan. It is an older bug, and the owner has not
decided yet.

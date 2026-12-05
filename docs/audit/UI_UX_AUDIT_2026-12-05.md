# PlanVisAR app: UI/UX audit, 2026-12-05

Scope: every screen of `app/` at phone (Pixel 7 / 390 px) and desktop (1440 px), light theme, demo mode.
Out of scope, as asked: the AI pipeline (real image analysis on the backend).
Method: Impeccable `audit` + `polish` playbooks, its source detector, screenshots of every route, and a new
no-pipeline Playwright suite (`app/e2e-ui/`).
The "Survey pin" identity (PR #7) is final, so this was a refinement pass. Nothing was redesigned.

## Health score (before fixes)

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 3 | Confirm dialogs opened with focus on the destructive button |
| 2 | Performance | 3 | Routes are lazy; three.js and Learn chunks are large but load only where used |
| 3 | Theming | 3 | Full tokens and dark mode; fixed white/black only on drawing, 3D and camera surfaces, on purpose |
| 4 | Responsive | 3 | Works at both sizes, 44 px targets; 11 px tab labels |
| 5 | Implementation integrity | 2 | Generated-UI tells: side-tab callouts, hard block shadows, a pill shape off the radius system |
| **Total** | | **14/20** | **Good** |

## Integrity verdict

Pass, with fixes. The app has a real, product-specific system: drafting-sheet project cards with a title
block, a plan drawn on a measuring grid, tokens where each colour has one meaning, and copy in plain words.
It was let down by a handful of stock "AI-made UI" habits that came from no brief. Those are now removed.

## Findings and what was done

| Sev | Finding | Where | Status |
|---|---|---|---|
| P1 | Delete-project and Clear-all-data dialogs focus the **destructive** button on open: Enter deletes. React `autoFocus` runs before `showModal()`, so the browser picked the first button. | `components/Dialog.tsx` | **Fixed**: the dialog now focuses `[data-autofocus]` after `showModal()`. Now "Keep it" / "Cancel" take focus. Covered by e2e. |
| P2 | Side-tab callouts (4 px coloured `border-left`) on every notice, and on the Learn node detail | `styles/global.css`, `learn.module.css` | **Fixed**: ruled box with a hairline border all round in the signal colour, wash inside |
| P2 | Hard offset block shadows (`4px 4px 0`, `6px 6px 0`) on the toast, dialog and card hover: a neo-brutalist costume the identity never chose | `Toast`, `Dialog`, `projects.module.css` | **Fixed**: one soft ink-tinted lift; card hover no longer jumps 2 px |
| P2 | Text below 12 px: tab-bar labels 11 px, card fact labels 12 px, 3D room labels 12 px, Learn/AR captions 11 px | several | **Fixed**: 12–13 px |
| P2 | Reduced motion killed every transition with a global 0.01 ms rule, which also made the loading bar vanish | `global.css` | **Fixed**: targeted rules. Movement stops, the indeterminate bar becomes a still bar, colour fades stay |
| P2 | 3D page title was only a number ("6.1 × 7.9 m") | `ViewerPage.tsx` | **Fixed**: "3D view" with the size beside it in muted text |
| P3 | AR fallback notice repeated itself across three sentences | `ModelViewerFallback.tsx` | **Fixed**: same facts, shorter |
| P3 | AR overlay chips were 999 px pills, off the app's 4/8 px radii | `ar.module.css` | **Fixed**: `--radius-m` |
| P3 | Browser surfaces unthemed (text selection, caret, scrollbar) | `global.css` | **Fixed**: accent selection and caret, graphite scrollbar |
| P3 | Delete on project cards looked the same as Rename | `ProjectCard.tsx` | **Fixed**: turns danger-red on hover |
| — | Live map on a phone: the "Waiting for a phone" card covers most of the plan | `livemap.module.css` | Left as is: it is the laptop's screen. A phone user is on the wrong device, and the card explains the next step |
| — | Sample data: rooms named "Room 4/5/6", a "Room 6" label sitting on a wall, and a black blob in the "Large house (AI output)" thumbnail | sample JSON | Not changed: this is real model output shown as an example, not UI |
| — | Detector advisory: grid backgrounds on the plan and the card thumbnails | `plan`, `projects` CSS | Kept: these are measuring/blueprint surfaces, which is the case the rule allows |

Still open (not fixed here): 3D room labels can overlap when rooms are close ("Room 6" over "Bathroom" in
the Two-bedroom flat). Fixing it needs label collision handling in the viewer, which is a feature, not polish.

## End-to-end results (no pipeline)

`pnpm e2e:ui`, phone and desktop, against the built app: **20 passed, 2 skipped on purpose** (the two-browser
and keyboard tests run on desktop only). It covers the library (seed, rename, delete, dialog focus), new project
(add example, import JSON, reject bad JSON), demo-mode upload, plan (rooms toggle, set size, one-wall mode,
downloads), 3D viewer (toggles, GLB export), AR fallback, live map (demo walk, and a phone test walk driving
the laptop map through the hub), settings (units, clear data, examples back), 404 and skip link, and offline
reload. Unit tests 140/140, lint and typecheck clean, no console errors on any route, Chrome reports the PWA
installable.

Not tested: the real AI pipeline (out of scope), real WebXR on a phone (needs a device), and dark mode by eye.

## Positive findings

- Landmarks, a skip link, labelled forms, `aria-pressed` segmented controls and visible `:focus-visible` rings everywhere.
- Every route renders with **no console errors**, and Chrome reports **no installability errors**.
- Empty, loading, offline, error and demo states exist and say what to do next.
- Tokens state their contrast. Dark mode is complete.

## How to re-run

```bash
cd app
pnpm build && pnpm preview --port 4173 --strictPort      # shell 1
python ../deliverables/livemap/server.py                 # shell 2, only for the two-browser live-map test
pnpm e2e:ui
node scripts/screenshots.mjs http://127.0.0.1:4173 screenshots
```

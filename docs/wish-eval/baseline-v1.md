# Wish evaluation · baseline v1 hybrid audit

*For the first fully fresh 14-case run, including its caveats, see [baseline-v1.1-fresh.md](baseline-v1.1-fresh.md).*

*Status: **hybrid**. Thirteen models come from saved gallery sessions that were re-rendered, re-exported and checked with the current CLI; M02 is a fresh isolated headless run. It is not yet a fully fresh 14-case prompt-to-model baseline. After dataset v1.1 added the multi-view gate, the 13 historical sessions were re-audited with labeled quad sheets and M02 was run with the same contract.*

![Retrospective baseline contact sheet](baseline-v1-contact-sheet.jpg)

Multi-view sheets for the same 13 sessions:

![Retrospective baseline multi-view contact sheet](baseline-v1-multiview-contact-sheet.jpg)

## Result

Fourteen cases. Thirteen have a saved historical session. M02 (spur gear) was added for the fixed benchmark and has now been run fresh with the current tool plugin.

| Case | Saved session | Rev | Automated | Notes |
| --- | --- | --- | --- | --- |
| `G01-ivory-die` | `b581172f` | 25 | pass | 16 mm |
| `G02-lego-brick` | `3015f867` | 20 | pass-with-warnings | snapshot: bevel width clamped |
| `G03-rubiks-cube` | `d1e70a3a` | 5 | pass | 57.36 mm |
| `G04-mochi-dino` | `c44713ed` | 8 | pass | 128.134 mm |
| `P01-teddy-bear` | `c28007fd` | 4 | pass | component info; Studio-only finish |
| `P02-cream-bunny` | `9c47dd57` | 19 | pass | component info; Studio-only finish |
| `L01-temple-of-heaven` | `1af0860c` | 26 | pass-with-warnings | snapshot: segment counts clamped |
| `L02-taj-mahal` | `99ae411f` | 22 | pass-with-warnings | snapshot: open revolve profile ended on axis |
| `L03-chichen-itza` | `d7723703` | 15 | pass | — |
| `L04-sydney-opera-house` | `becb8f89` | 169 | pass | — |
| `M01-m8-bolt` | `021b89c5` | 16 | pass | — |
| `M02-spur-gear` | `9944ff79` | 10 | pass | **fresh** current-plugin run; 33×10 mm; 1 watertight solid |
| `V01-tidal-vessel` | `cli-vessel` | 3 | pass | built-in reference state |
| `V02-white-mug` | `9b1c3508` | 3 | pass | — |

Combined automated harness summary (13 historical + fresh M02): **14/14 present; 11 pass, 3 pass-with-warnings, 0 fail, 0 missing, 0 invalid**. All 14 passed unit, dimension, file-existence, file-freshness, finish-stage and v1.1 multi-view evidence requirements. Four historical cases (P01, P02, L01, L02) contain multi-component detail groups reported as informational.

## Method

1. Copied the relevant persisted session documents from `~/.tim-3d-studio/sessions` into a private workspace copy; the originals were not changed.
2. Re-rendered each session at 2048 px from the iso view and a labeled quad view, and re-exported GLB using the current repository CLI.
3. Ran `tim3d check` with the dataset's exact prompt, category, unit, dimension target/tolerance, `caseId`, `finishStage=studio`, and the fresh render, multi-view and export paths.
4. Aggregated the manifests with `tim3d eval` against `wishes.v1.1.json`.

5. For M02, ran the exact prompt in an isolated headless DSH profile backed by the current plugin package (packaged from commit `13ca496`), with separate state/export directories. Re-rendered the 2048 px hero and labeled quad, re-exported GLB, ran WishCheck with the dataset's metadata (33 mm ±10%, `finishStage=studio`) and recorded the manifest.
6. Aggregated 13 historical manifests plus the M02 manifest with `tim3d eval` against `wishes.v1.1.json`.

The historical evidence is under `.qa/wish-eval-baseline/`; the fresh M02 run is under `.qa/wish-eval-fresh/M02-spur-gear/`. Both are intentionally not committed; the images and this report are.

## Findings

### 1. Component-count warnings were too broad

The first audit run marked every multi-component part as a warning, producing five noisy `ready-with-warnings` results. Grouped detail parts (eye glints, blush, toes, columns, doors, trim and finials) are legitimate. `solids.single-component` now reports those groups as **info**, while still exposing the component list. The gate now asks authors to inspect the primary body separately; an explicit primary-part semantic check is future work.

### 2. Snapshot warnings are real but distinct

Three cases still report engine snapshot warnings:

- LEGO: a bevel width was clamped to fit the edge geometry.
- Temple of Heaven: high revolve/torus segment requests were clamped to the engine limits.
- Taj Mahal: an open revolve profile never reached the axis and both ends were joined.

These remain warnings rather than failures: they are truthful signs that the built geometry differed from a requested parameter, not non-manifold geometry.

### 3. Studio-only renders expose the finish gap

These renders use the current Studio renderer. The plush teddy and bunny look soft but have no rendered fur fibers; the accepted gallery versions used an external fur finishing pass. The baseline declares `finishStage=studio` for all cases, so it does not claim GLB-property fur. A manual finish review is still required.

### 4. The new gear case now has a fresh run

`M02-spur-gear` was run with the exact dataset prompt in an isolated headless profile. The result is one watertight mechanical solid (3,668 triangles), 20 teeth, 33 × 10 mm overall, with a 5-spoke lightened web and an 8 mm bore. WishCheck reported 16/16 checks passed with `finishStage=studio`. The run took roughly four minutes of wall time.

### 5. What is still historical

The other 13 cases remain saved gallery sessions; none was re-generated for this audit. Keep the distinction between the fresh M02 result and the historical 13.

## Manual review

The contact sheet is a review aid, not an acceptance substitute. Preliminary visual inspection found no structural breakage in the 13 historical renders; the plush finish items above are the expected open finding. For the fresh M02 result, the hero and quad sheets show 20 teeth, a centered bore and five lightening windows; the top view is clean.

### Fresh M02 images

![Fresh M02 gear hero](runs/M02-spur-gear/hero.png)

![Fresh M02 gear labeled quad](runs/M02-spur-gear/multiview.png)

A formal manual pass against each case's `manualAcceptance` checklist, including side/back views for complex objects, remains open outside the M02 spot check.

## What this does not prove

- It does not prove the 14 fixed prompts have a fresh first-pass pass rate: 13 models come from earlier, differently orchestrated runs; only M02 is fresh.
- It does not supply per-case tool turns, wall time or human post-processing for the 13 historical cases, and it does not include external finishing stages.
- The fresh M02 run used the plugin built at commit `13ca496`; later code changes are not represented in that run.

The next valid fully fresh baseline is an isolated-profile run of all 14 prompts, storing manifests and manual review sheets together. The runbook is in [README.md](README.md).

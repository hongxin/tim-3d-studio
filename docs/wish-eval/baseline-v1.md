# Wish evaluation · baseline v1 retrospective audit

*Status: **retrospective**. This is an audit of saved gallery sessions that were re-rendered, re-exported and checked with the current CLI. It is not the first fresh prompt-to-model benchmark run. After dataset v1.1 added the multi-view gate, the same sessions were re-audited with labeled quad sheets; the score below is unchanged.*

![Retrospective baseline contact sheet](baseline-v1-contact-sheet.jpg)

Multi-view sheets for the same 13 sessions:

![Retrospective baseline multi-view contact sheet](baseline-v1-multiview-contact-sheet.jpg)

## Result

Fourteen cases. Thirteen have a saved historical session. One case (M02 spur gear) was added for the fixed benchmark and has no saved session.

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
| `M02-spur-gear` | — | — | missing | new case; no saved session |
| `V01-tidal-vessel` | `cli-vessel` | 3 | pass | built-in reference state |
| `V02-white-mug` | `9b1c3508` | 3 | pass | — |

Automated harness summary: **13/14 present; 10 pass, 3 pass-with-warnings, 0 fail, 1 missing**. All 13 present cases passed unit, dimension, file-existence, file-freshness, finish-stage and v1.1 multi-view evidence requirements. Four cases (P01, P02, L01, L02) contain multi-component detail groups reported as informational.

## Method

1. Copied the relevant persisted session documents from `~/.tim-3d-studio/sessions` into a private workspace copy; the originals were not changed.
2. Re-rendered each session at 2048 px from the iso view and a labeled quad view, and re-exported GLB using the current repository CLI.
3. Ran `tim3d check` with the dataset's exact prompt, category, unit, dimension target/tolerance, `caseId`, `finishStage=studio`, and the fresh render, multi-view and export paths.
4. Aggregated the manifests with `tim3d eval` against `wishes.v1.1.json`.

The full local evidence (session copies, 13 manifests, renders, GLBs, check logs, result summary) is under `.qa/wish-eval-baseline/`. It is intentionally not committed; the report and contact sheet are.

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

### 4. The new gear case has never been run

`M02-spur-gear` is missing because no saved gallery session corresponds to it. This is the main reason this is an audit, not a complete benchmark baseline.

## Manual review

The contact sheet is a review aid, not an acceptance substitute. Preliminary visual inspection found no structural breakage in the 13 renders; the plush finish item above is the expected open finding. A formal manual pass against each case's `manualAcceptance` checklist, including side/back views for complex objects, remains open.

## What this does not prove

- It does not prove the 14 fixed prompts have a first-pass pass rate: 13 models come from earlier, differently orchestrated runs.
- It does not supply per-case tool turns, wall time or human post-processing, and it does not include external finishing stages.
- It does not measure the new M02 case at all.

The next valid baseline is a fresh isolated-profile run of all 14 prompts, storing manifests and manual review sheets together. The runbook is in [README.md](README.md).

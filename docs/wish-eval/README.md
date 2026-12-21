# Wish evaluation · v2.1

*One fixed, versioned benchmark for the Wish contract. The artifact is the set of prompts, expected measurements, and review prompts; the harness validates the WishCheck evidence produced for each case.*

## Files

- [`wishes.v2.1.json`](wishes.v2.1.json) — current 14-case dataset: v2 prompts and anchors, plus a required labeled F/R/B/L turnaround with an embedded, verified Studio view plan. Legacy v2 remains the archival contract for earlier manifests.
- [`wishes.v2.json`](wishes.v2.json) — previous 14-case dataset: v1.1 prompts and labeled multi-view evidence (either quad or turnaround), with gallery sizes marked reference-only when the prompt does not pin a scale (`G04`, `P01`, `P02`, `V01`). Kept for archived manifests.
- [`wishes.v1.1.json`](wishes.v1.1.json) — the previous 14-case dataset used by the fresh v1.1 baseline; all gallery anchors were still required. Kept for archived manifests.
- [`wishes.v1.json`](wishes.v1.json) — the original v1 dataset (same prompts, no multi-view requirement). Kept for earlier archived manifests. Do not edit a published version in place: make a new minor version for added gates, and use a new major version such as v3 when prompts or anchors change.
- [`baseline-v1.md`](baseline-v1.md) — hybrid audit: 13 saved gallery sessions plus one fresh M02 gear run, rendered and checked with the current CLI. It is not the fully fresh 14-case baseline.
- [`baseline-v1.1-fresh.md`](baseline-v1.1-fresh.md) — the first full 14-case fresh run, with the timeout/resume, hidden-size-anchor and workspace-visibility caveats.
- [`baseline-v2-rescore.md`](baseline-v2-rescore.md) — re-scores those same v1.1 manifests under dataset v2; removes the hidden size fail without a new model run.
- [`baseline-v2-clean-pilot.md`](baseline-v2-clean-pilot.md) — one-case repository-free pilot (G02) under v2 using a runtime-only plugin tarball and an isolated profile; not the full clean-room baseline.
- [`baseline-v2.1-clean.md`](baseline-v2.1-clean.md) — the full 14-case repository-free baseline under v2.1: 13 pass, 1 pass-with-warnings, 0 fail, automatedPass 14; per-case temporary roots, a working inner shell and no timeouts.
- [`clean-room.md`](clean-room.md) — the repository-free protocol, commands and remaining isolation limits.
- `tim3d eval` in the CLI — validates the dataset and aggregates matching WishCheck manifests.

## What is automated

The evaluator can run:

```bash
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.1.json --manifests ./wishcheck-manifests --json
```

It checks the dataset schema, matches manifests by `caseId`, and verifies the automated gates recorded in each manifest:

- category, prompt, case id and expected unit match;
- the dimension target and tolerance were declared and passed when `maxDimensionRequired` is true; reference-only anchors are recorded in the outcome instead of enforced;
- minimum visible solids and solid-only readiness match the case expectations (v1 counts named base Sculta solids; instanced copies are reported under assembly facts, not added to that count);
- the finish stage was declared (external/mixed finishes need a `finishNote`);
- render, multi-view and export files exist, are non-empty, and are fresh relative to the document revision; the multi-view path must differ from the hero render path.
- where the host can read files, a supplied review-sheet PNG is checked for a square 2×2 structure with four non-blank panels and label-like marks; a mismatch adds a WARN.
- v2.1 additionally requires a **verified F/R/B/L turnaround** view plan: ordered views, canonical label strings, matching document id/revision/unit, `labelsRendered=true`, no yaw rotation, and a SHA-256 digest binding the plan to the decoded pixels. A quad, an unstamped PNG, or a stale plan fails the case.

A case with no manifest is `missing`; duplicate or malformed case data is `invalid`. A manifest with no FAIL but with WARN items is `pass-with-warnings`.

## Review-sheet view plans

Studio quad/turnaround review renders (and only those two sheet views) carry a PNG `tEXt` chunk keyed `tim3d.review-sheet`. Its JSON uses schema `tim3d.review-sheet/1`:

- `kind`: `quad` or `turnaround`; `layout`: `2x2`; row-major `views` and matching visible `labels` — quad `front/right/top/iso` with `F/R/T/ISO`, turnaround `front/right/back/left` with `FRONT/RIGHT/BACK/LEFT`;
- `labelsRendered`, `transparent`, `width`, `height`;
- `documentId`, `revision`, `unit` and `yawDeg` from the render;
- `sha256`: SHA-256 over the UTF-8 JSON of the canonical plan fields without `sha256`, followed by the decoded RGBA pixel buffer.

`analyzeReviewSheetPng` reports `viewPlanStatus` as `verified`, `invalid` or `missing`. A missing plan leaves only the structural heuristic; an invalid plan (wrong canonical views/labels, image size, digest, or plan shape) adds a WARN. Dataset v2.1 requires `verified` plus a labeled turnaround from the current document revision with `yawDeg=0` and the four-panel structural check. This binds the renderer's declared view order and labels to the pixels. When the verified plan's document id/revision/unit matches the current document, WishCheck also re-renders the sheet from the live session and compares decoded pixels, reporting a `deliverables.multiview-render` model-match check; a stale or externally modified sheet with a self-consistent plan therefore warns. It still does not OCR labels or certify arbitrary externally produced images.

## What is not automated

- **Modeling.** The benchmark prompts still have to be run in an isolated DSH profile/session; the [clean-room protocol](clean-room.md) describes the runtime-only package and temporary environment. The harness does not call an LLM.
- **Visual acceptance.** Likeness, composition, readability of details and whether a plush finish is convincing remain manual. Studio review sheets carry an embedded view plan that WishCheck verifies and, for the current document revision, re-renders for a pixel comparison; arbitrary external images or screenshots remain unverified, and the label pixels are not OCR'd. The `manualAcceptance` list in each case is the review sheet.
- **Cost.** Tool turns, wall time and human post-processing are not in WishCheck. Record them alongside the run (for example from the DSH session log or a run sheet). The check manifest is the artifact gate, not the complete cost record.

## Cases

| id | category | size target | title |
| --- | --- | --- | --- |
| `G01-ivory-die` | general | 16 mm ±15% | Ivory die |
| `G02-lego-brick` | general | 31.8 mm ±10% | LEGO 2×4 brick |
| `G03-rubiks-cube` | general | 57 mm ±10% | Rubik’s cube |
| `G04-mochi-dino` | general | 128 mm ±20% | Mochi dinosaur |
| `P01-teddy-bear` | plush | 314.1 mm ±20% | Cream plush teddy bear |
| `P02-cream-bunny` | plush | 455 mm ±20% | Cream plush bunny |
| `L01-temple-of-heaven` | landmark | 200 mm ±10% | Temple of Heaven |
| `L02-taj-mahal` | landmark | 200 mm ±10% | Taj Mahal |
| `L03-chichen-itza` | landmark | 200 mm ±10% | Chichen Itza |
| `L04-sydney-opera-house` | landmark | 200 mm ±10% | Sydney Opera House |
| `M01-m8-bolt` | mechanical | 35.3 mm ±10% | M8×30 hex bolt |
| `M02-spur-gear` | mechanical | 33 mm ±10% | 20-tooth spur gear |
| `V01-tidal-vessel` | vessel | 212 mm ±15% | Tidal Vessel |
| `V02-white-mug` | vessel | 120 mm ±15% | White ceramic mug |

Anchors for prompts that do not state a size (for example the original teddy, bunny, dino and Tidal Vessel prompts) come from the accepted gallery results. They are part of this version and should be revised only in a new dataset version.

## Run protocol

1. Freeze the environment: repo commit, installed plugin/package version, DSH version, model/provider and date. Use an isolated profile/session per case.
2. Give the agent exactly the case `prompt` (do not add the expected dimensions or the manual review sheet). One run may be one session or a parallel batch, but record the isolation method.
3. Let the agent finish the model and the default 2048 px 3/4 PNG + GLB. Render a separate 2048 px labeled F/R/B/L turnaround before WishCheck if the run did not produce one (`--view turnaround --labels --size 2048`). Studio embeds the view plan automatically. Legacy dataset v2 still accepted a labeled F/R/T/ISO quad or turnaround; v2.1 requires the turnaround. If an external finishing step is used (for example Cycles fur), record its `finishStage` and `finishNote`.
4. Run WishCheck against the resulting session. Prefer an evaluator-run check after the agent finishes so target dimensions do not leak into the modeling prompt. Supply `caseId`, the exact `prompt`, category, expected unit, finish stage, and the render, multi-view and export paths. Supply `expectedMaxDimension` and tolerance only for required anchors; when `maxDimensionRequired` is false, omit the target or treat its output as reference information, not a gate. Write the manifest as `<caseId>.wishcheck.json`.
5. Review the 3/4 render and the multi-view sheet (side/top/back for complex objects) against that case's `manualAcceptance`; mark the visual result separately.
6. Put all manifests in one directory and run the CLI aggregation command above. Keep the dataset, manifests, renders, multi-view sheets and export files with the run record.

Example for one case (fill in the session and file paths; values come from `wishes.v2.1.json`):

```bash
node bin/tim3d.mjs render <session> --view turnaround --labels --size 2048 --out ./runs/G01/g01-turnaround.png
node bin/tim3d.mjs check <session> \
  --category general --case-id G01-ivory-die \
  --prompt "帮我建个象牙白骰子，圆润一点，单位 mm。" \
  --expected-unit mm --expected-max 16 --tolerance 15 \
  --finish-stage studio \
  --render ./runs/G01/render/g01.png --multiview ./runs/G01/g01-turnaround.png \
  --export ./runs/G01/export/g01.glb \
  --out ./wishcheck-manifests/G01-ivory-die.wishcheck.json
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.1.json --manifests ./wishcheck-manifests
```

If the modeling agent calls `tim3d_studio(action="check")` itself, it must still pass the same `caseId`, `prompt`, target, finish stage and evidence paths, including a distinct `multiviewPath`. The evaluation harness cannot recover metadata that was never recorded. A full v2.1 clean-room baseline is recorded in [`baseline-v2.1-clean.md`](baseline-v2.1-clean.md): **13 pass, 1 pass-with-warnings, 0 fail, automatedPass 14**, with no missing or invalid cases. The archived v1.1 and v2 manifests predate the embedded view plan and therefore fail the v2.1 turnaround-plan gate.

## Interpretation

- `pass`: automated gates and requirements all pass, no WARN items.
- `pass-with-warnings`: automated requirements pass, but the report contains WARN items that need review.
- `fail`: at least one required gate or manifest requirement failed.
- `missing` / `invalid`: no usable manifest / duplicate or malformed case data.
- Every outcome still needs manual visual review. A manifest that declares `finishStage="external"` is a declaration that the final image contains something not present in the GLB; it is not evidence that the GLB contains it.

See the [Wish reliability plan](../WISH_RELIABILITY.md) for the contract and the remaining slices.

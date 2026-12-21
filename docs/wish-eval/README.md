# Wish evaluation · v2

*One fixed, versioned benchmark for the Wish contract. The artifact is the set of prompts, expected measurements, and review prompts; the harness validates the WishCheck evidence produced for each case.*

## Files

- [`wishes.v2.json`](wishes.v2.json) — current 14-case dataset: v1.1 prompts and required multi-view evidence, with gallery sizes marked reference-only when the prompt does not pin a scale (`G04`, `P01`, `P02`, `V01`). Other anchors stay required.
- [`wishes.v1.1.json`](wishes.v1.1.json) — the previous 14-case dataset used by the fresh v1.1 baseline; all gallery anchors were still required. Kept for archived manifests.
- [`wishes.v1.json`](wishes.v1.json) — the original v1 dataset (same prompts, no multi-view requirement). Kept for earlier archived manifests. Do not edit a published version in place: make a new minor version for added gates, and use a new major version such as v3 when prompts or anchors change.
- [`baseline-v1.md`](baseline-v1.md) — hybrid audit: 13 saved gallery sessions plus one fresh M02 gear run, rendered and checked with the current CLI. It is not the fully fresh 14-case baseline.
- [`baseline-v1.1-fresh.md`](baseline-v1.1-fresh.md) — the first full 14-case fresh run, with the timeout/resume, hidden-size-anchor and workspace-visibility caveats.
- [`baseline-v2-rescore.md`](baseline-v2-rescore.md) — re-scores those same v1.1 manifests under dataset v2; removes the hidden size fail without a new model run.
- [`baseline-v2-clean-pilot.md`](baseline-v2-clean-pilot.md) — one-case repository-free pilot (G02) under v2 using a runtime-only plugin tarball and an isolated profile; not the full clean-room baseline.
- [`clean-room.md`](clean-room.md) — the repository-free protocol, commands and remaining isolation limits.
- `tim3d eval` in the CLI — validates the dataset and aggregates matching WishCheck manifests.

## What is automated

The evaluator can run:

```bash
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.json --manifests ./wishcheck-manifests --json
```

It checks the dataset schema, matches manifests by `caseId`, and verifies the automated gates recorded in each manifest:

- category, prompt, case id and expected unit match;
- the dimension target and tolerance were declared and passed when `maxDimensionRequired` is true; reference-only anchors are recorded in the outcome instead of enforced;
- minimum visible solids and solid-only readiness match the case expectations (v1 counts named base Sculta solids; instanced copies are reported under assembly facts, not added to that count);
- the finish stage was declared (external/mixed finishes need a `finishNote`);
- render, multi-view and export files exist, are non-empty, and are fresh relative to the document revision; the multi-view path must differ from the hero render path.
- where the host can read files, a supplied review-sheet PNG is checked for a square 2×2 structure with four non-blank panels and label-like marks; a mismatch adds a WARN (advisory in v2).

A case with no manifest is `missing`; duplicate or malformed case data is `invalid`. A manifest with no FAIL but with WARN items is `pass-with-warnings`.

## What is not automated

- **Modeling.** The benchmark prompts still have to be run in an isolated DSH profile/session; the [clean-room protocol](clean-room.md) describes the runtime-only package and temporary environment. The harness does not call an LLM.
- **Visual acceptance.** Likeness, composition, readability of details, the actual camera/label identity of a review sheet, and whether a plush finish is convincing remain manual. The `manualAcceptance` list in each case is the review sheet.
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
3. Let the agent finish the model and the default 2048 px 3/4 PNG + GLB. Render a separate 2048 px labeled review sheet before WishCheck if the run did not produce one. Use the F/R/T/ISO quad (`view=quad`) or, for true back/left coverage, the 2×2 F/R/B/L turnaround (`view=turnaround`), with labels on. If an external finishing step is used (for example Cycles fur), record its `finishStage` and `finishNote`.
4. Run WishCheck against the resulting session. Prefer an evaluator-run check after the agent finishes so target dimensions do not leak into the modeling prompt. Supply `caseId`, the exact `prompt`, category, expected unit, finish stage, and the render, multi-view and export paths. Supply `expectedMaxDimension` and tolerance only for required anchors; when `maxDimensionRequired` is false, omit the target or treat its output as reference information, not a gate. Write the manifest as `<caseId>.wishcheck.json`.
5. Review the 3/4 render and the multi-view sheet (side/top/back for complex objects) against that case's `manualAcceptance`; mark the visual result separately.
6. Put all manifests in one directory and run the CLI aggregation command above. Keep the dataset, manifests, renders, multi-view sheets and export files with the run record.

Example for one case (fill in the session and file paths; values come from `wishes.v2.json`):

```bash
node bin/tim3d.mjs render <session> --view quad --labels --size 2048 --out ./runs/G01/g01-quad.png
# optional stronger sheet with true back/left views:
node bin/tim3d.mjs render <session> --view turnaround --labels --size 2048 --out ./runs/G01/g01-turnaround.png
node bin/tim3d.mjs check <session> \
  --category general --case-id G01-ivory-die \
  --prompt "帮我建个象牙白骰子，圆润一点，单位 mm。" \
  --expected-unit mm --expected-max 16 --tolerance 15 \
  --finish-stage studio \
  --render ./runs/G01/render/g01.png --multiview ./runs/G01/g01-quad.png \
  --export ./runs/G01/export/g01.glb \
  --out ./wishcheck-manifests/G01-ivory-die.wishcheck.json
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.json --manifests ./wishcheck-manifests
```

If the modeling agent calls `tim3d_studio(action="check")` itself, it must still pass the same `caseId`, `prompt`, target, finish stage and evidence paths, including a distinct `multiviewPath`. The evaluation harness cannot recover metadata that was never recorded.

## Interpretation

- `pass`: automated gates and requirements all pass, no WARN items.
- `pass-with-warnings`: automated requirements pass, but the report contains WARN items that need review.
- `fail`: at least one required gate or manifest requirement failed.
- `missing` / `invalid`: no usable manifest / duplicate or malformed case data.
- Every outcome still needs manual visual review. A manifest that declares `finishStage="external"` is a declaration that the final image contains something not present in the GLB; it is not evidence that the GLB contains it.

See the [Wish reliability plan](../WISH_RELIABILITY.md) for the contract and the remaining slices.

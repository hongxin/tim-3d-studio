# Wish evaluation · v2 size-anchor rescore

*Status: **contract correction, not a new model run**. The 14 v1.1 fresh-session manifests were re-scored with dataset v2. Dataset v2 keeps every prompt, category, manual acceptance item, unit, tolerance, minimum-solid and evidence requirement from v1.1; it marks four gallery-derived size anchors as reference-only for prompts that do not pin a scale.*

See the underlying fresh run in [baseline-v1.1-fresh.md](baseline-v1.1-fresh.md) and the current fixed dataset in [wishes.v2.json](wishes.v2.json).

The same v2 contract has a single-case repository-free pilot in [baseline-v2-clean-pilot.md](baseline-v2-clean-pilot.md); that is not yet a full 14-case clean-room baseline.

## What changed

- Dataset v2 adds `expected.maxDimensionRequired`. The default is `true` when a size anchor is present.
- `G04-mochi-dino`, `P01-teddy-bear`, `P02-cream-bunny` and `V01-tidal-vessel` set it to `false`. Their prompts specify the object but no scale; their gallery sizes remain documented reference anchors for manual review.
- `tim3d eval` skips automated target checks for reference-only anchors and records `dimensionAnchor: "reference-only"` in the case outcome. Other anchors remain required.
- The rescore command was:

```bash
node bin/tim3d.mjs eval docs/wish-eval/wishes.v2.json \
  --manifests .qa/wish-eval-fresh-full/manifests --json
```

## Result

**14/14 present; 12 pass, 2 pass-with-warnings, 0 fail, 0 missing, 0 invalid; automatedPass 14.**

| Case | v1.1 automated | v2 automated | Size anchor under v2 |
| --- | --- | --- | --- |
| `G04-mochi-dino` | pass | pass | reference-only |
| `P01-teddy-bear` | pass | pass | reference-only |
| `P02-cream-bunny` | **fail** | **pass-with-warnings** | reference-only |
| `V01-tidal-vessel` | pass | pass | reference-only |
| `L01-temple-of-heaven` | pass-with-warnings | pass-with-warnings | required |
| All other nine | pass | pass | required |

`P02-cream-bunny` changes from fail to pass-with-warnings. Its existing manifest was generated while WishCheck was asked to enforce the old 455 mm target, so it still carries a `dimensions.expected` warning for the 301.296 mm result. Dataset v2 records that target as reference-only and does not fail the case for it.

Future v2 runs should omit `expectedMaxDimension` for reference-only anchors (or treat the check output as reference only), so their manifests do not present an optional gallery size as a target failure.

## What this proves, and what it does not

It removes the hidden size gate from the automated benchmark contract while keeping the prompts and every visual/evidence requirement unchanged. It also keeps the reference sizes visible for manual review instead of silently deleting them.

It is **not** a clean-room baseline: the same v1.1 sessions were used, and those agents could read the repository. It also does not resolve P01's timeout/resume cost, does not complete manual acceptance review, and does not validate the semantic content of multi-view images (a later advisory structural review-sheet check is noted in WISH_RELIABILITY). Those remain open in [WISH_RELIABILITY.md](../WISH_RELIABILITY.md).

## Next

Run a clean-room baseline with repository-free workspaces, while recording the v2 anchor policy and any remaining prompt-pinned precision requirements.

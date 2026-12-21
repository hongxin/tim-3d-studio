# Wish evaluation · clean-room baseline v2.1

*Status: **full 14-case repository-free baseline**. All 14 prompts were run in fresh isolated headless sessions on 2026-12-21 using the runtime-only plugin package built from commit `cbc6a5a` and evaluated with the checkout CLI under dataset v2.1. Each case had its own clean, copied DSH home/profile, workspace, state and export tree outside the repository, under opaque run names. All 14 agents completed; there was no timeout or resume. The host could not recursively sandbox, so the child shell ran with `danger-full-access`; that removed the write sandbox, not the repository-free paths. Network and OS-level read access remain. Results: **13 pass, 1 pass-with-warnings, 0 fail, 0 missing, 0 invalid; automatedPass 14**. See [isolation limits](#limits) and the [clean-room protocol](clean-room.md).*

*The earlier [v1.1 fresh baseline](baseline-v1.1-fresh.md) and [v2 size-anchor rescore](baseline-v2-rescore.md) remain readable, but their manifests predate the embedded view plan and cannot satisfy v2.1.*

![Clean-room v2.1 3/4 renders](baseline-v2.1-clean-heroes.jpg)

![Clean-room v2.1 labeled F/R/B/L turnaround review sheets](baseline-v2.1-clean-multiviews.jpg)

![Agent-declared mixed/external hero renders](baseline-v2.1-clean-mixed-heroes.jpg)

## Result

**14/14 present; 13 pass, 1 pass-with-warnings, 0 fail, 0 missing, 0 invalid; automatedPass 14.**

| Case | Longest edge (actual / target) | Automated | Agent wall | Tool calls | Notes |
| --- | --- | --- | --- | --- | --- |
| `G01-ivory-die` | 15.999 / 16 ±15% | pass | 4.1 min | 73 | — |
| `G02-lego-brick` | 31.8 / 31.8 ±10% | pass | 7.1 min | 83 | mixed finish; external Cycles hero |
| `G03-rubiks-cube` | 57 / 57 ±10% | pass | 6.2 min | 91 | — |
| `G04-mochi-dino` | 174.226 / 128 ±20% (ref) | pass | 17.2 min | 162 | reference-only size |
| `P01-teddy-bear` | 324.34 / 314.1 ±20% (ref) | pass | 46.4 min | 281 | mixed finish; external Cycles fur; reference-only size |
| `P02-cream-bunny` | 326.861 / 455 ±20% (ref) | pass | 28.0 min | 135 | mixed finish; external Cycles fur; reference-only size |
| `L01-temple-of-heaven` | 200 / 200 ±10% | pass-with-warnings | 8.7 min | 94 | five `torus` calls requested `segs=128`, clamped to 96 |
| `L02-taj-mahal` | 200 / 200 ±10% | pass | 7.8 min | 93 | — |
| `L03-chichen-itza` | 200 / 200 ±10% | pass | 8.9 min | 120 | — |
| `L04-sydney-opera-house` | 200 / 200 ±10% | pass | 10.3 min | 146 | — |
| `M01-m8-bolt` | 35.3 / 35.3 ±10% | pass | 16.4 min | 231 | — |
| `M02-spur-gear` | 33 / 33 ±10% | pass | 8.4 min | 116 | — |
| `V01-tidal-vessel` | 212 / 212 ±15% (ref) | pass | 9.7 min | 116 | mixed finish; external Blender hero; reference-only size |
| `V02-white-mug` | 121.005 / 120 ±15% | pass | 23.0 min | 242 | mixed finish; external Cycles hero |

All 14 passed unit, watertight/manifold/winding, file-existence, file-freshness, finish-stage, required multi-view and verified-turnaround-plan requirements. All 14 review sheets were structured 2×2 turnarounds with `viewPlanStatus = verified`; none was missing or invalid. The only automated warning was L01's five torus segment clamps; its geometry, exports and evidence all passed.

The agent effort summed over the 14 concurrent sessions was **12,131.9 seconds (3 h 22 min)**, with a **65.2-minute** elapsed run, **1,983 tool calls**, **1,661 model steps** and **245.5M provider-accounted tokens** (1.47M input, 1.67M output, 242.4M cache reads). All 14 cases used the shell; the most used tools were `bash` (596 calls), `tim3d_studio` (531), `read_image` (463), and `tim3d_solid` (260). Agent wall times in the table are per-case, not elapsed time.

## Method

1. Built the runtime-only package at commit `cbc6a5a` with `npm run pack:runtime`. It contains the built plugin/CLI/MCP bundles, locale, notices and DSH patch; `docs/`, `src/`, `scripts/`, `tests/`, `.qa/` and source maps are absent. The package was installed into a private `tim3d-wish-clean` DSH profile under a temporary `HOME`/`DSH_HOME` outside the checkout.
2. Copied that clean base once per case. Each copy received `work/`, `state/` and `exports/` directories under an opaque `r01`–`r14` run id. Case ids, titles and the evaluator mapping stayed outside the agent tree. Prompts were passed as the headless task argument.
3. Ran DSH 0.3.0-rc.2 with `deepseek-official/deepseek-flash`, `reasoningEffort=max`, four concurrent cases and a 60-minute per-case process cap. Every session exited normally.
4. On this host the harness itself is filesystem-sandboxed, so recursive `sandbox-exec` is unavailable. The child shell therefore ran with `--permission-mode danger-full-access --approval-policy never`. Working directories, HOME, DSH_HOME, PATH, TMPDIR and TIM3D paths still contained no repository path; there was no OS-level read denial and network access remained.
5. After each agent exited, the evaluator used the checkout CLI, not agent-side evidence files, to render a 2048 px iso hero, a separate 2048 px labeled F/R/B/L turnaround (whose view plan was embedded by Studio), export GLB, and run `tim3d check` with the case category, exact prompt, unit and finishStage=studio. Size targets were supplied only when `maxDimensionRequired` is true; v2.1 reference-only anchors were not injected.
6. Aggregated the 14 manifests with `tim3d eval docs/wish-eval/wishes.v2.1.json`. Local evidence (prompts, agent logs, state, evaluator renders, GLBs, manifests, metrics and copied DSH session logs) is under `.qa/wish-eval-clean-full/` and is intentionally not committed.

## Findings

### 1. Full v2.1 clean-room evidence is now recorded

All 14 current prompts ran with per-case temporary roots and produced the v2.1 evidence set. All 14 review sheets have verified turnaround view plans; there are no missing or invalid cases. The earlier v1.1 run had one hidden-size failure and a P01 timeout/resume; this run has neither. The remaining warning is L01's repeated torus segment clamp, already reported in the earlier baseline.

### 2. Reference-only anchors behaved as intended

Four prompts do not pin a size. Without repository artifacts, the agents chose 174.2 mm (dino), 324.3 mm (teddy), 326.9 mm (bunny) and 212 mm (vessel). Under v1.1 the 455 mm bunny anchor would have been a hidden failure; under v2.1 it is reference-only and the case passes. The pinned anchors all passed their declared tolerances.

### 3. A working shell changed agent behavior

All 14 sessions used the shell. Five agents went beyond Studio-only output and declared `finishStage=mixed`, producing their own external hero renders: G02 (Blender Cycles ABS lighting), P01 and P02 (Cycles short-pile fur), V01 (Blender lighting/compositing) and V02 (two-pass Cycles white-glaze render). The mixed-finish contact sheet shows those external heroes. The automated benchmark still uses the standardized Studio hero/turnaround, GLB and `finishStage=studio` check, so those external finishes are not present in the evaluated GLB; the agents' own mixed-finish declarations and notes are preserved in their work evidence. P01 finished in 46.4 minutes and no case hit the 60-minute cap.

### 4. Clean-room boundary and remaining visibility

No agent session or log contained the local checkout path or accessed the local dataset. Two sessions did encounter package-level hints: M01 ran the CLI help, which names `docs/wish-eval/wishes.v2.1.json`, and V01 read the runtime plugin's `package.json`, which exposes the public GitHub repository URL. Neither read the checkout or dataset. One session (V01) also searched the shared case-parent directory for a build keyword; the matches were generic installed-plugin files, including sibling plugin installs, not case prompts, state or DSH session logs, and it did not open sibling state/session trees. The shared parent is still enumerable, which is a reminder to use disjoint parents or remove completed roots early in future runs. Because network access remains enabled, a strictly blind public-source run would still need package-metadata stripping or network isolation; this run proves repository-free paths, not blindness to the public web.

### 5. Manual review status

The three contact sheets were reviewed informally. All 14 models read as their requested subjects, and no obvious structural failure was seen; the overviews include the mixed-finish external heroes separately because five Studio-only heroes do not show the declared render-only finish. Some checks used source/GLB inspection (for example, G01's opposite pips and G02's three underside tubes and embossed logos). The formal per-case `manualAcceptance` checkbox sign-off is still a separate review task.

## Limits

- **No OS-level read denial.** The repository is still present on the machine; the run removes it from the cwd, HOME, PATH, profile, package content and environment. A determined agent could still find it if it knew the absolute path.
- **Concurrent roots share a parent.** The 14 temporary case roots sat under one `/private/tmp` parent. V01 traversed that parent for plugin text and saw sibling plugin installs; it did not open sibling prompts, state or session logs. Disjoint parents and earlier cleanup would tighten this.
- **Network remains enabled.** Agents can research public references. M01 and V01 saw public package/CLI metadata, as noted above.
- **Write sandbox removed.** The nested-host fallback needed `danger-full-access` to make the inner shell work. It is a deviation from the preferred `workspace-write` preset; the run's isolation claims concern repository paths, not an OS write boundary.
- **Manual sign-off is open.** The standardized automated review passes 14/14, but the per-case human checklist is not formally signed off.
- **External finishes are not in the GLB.** Five agents declared mixed finishes and produced external heroes. The benchmark's automated evidence uses Studio renders; the GLB remains the usable native geometry. Semantic verification of external screenshots beyond Studio provenance, label OCR and silhouette comparison remain open.

This is a full repository-free automated v2.1 baseline for the current 14 prompts, not a blind network-isolated or formally manual-reviewed release gate.

# Wish reliability

*A product and engineering plan for turning Wish mode from a prompt technique into an acceptance contract.*

The Wish gallery proved that the geometry kernels can build complex, varied objects. It also showed where the product stops: specification defaults live in long, hand-written prompts; acceptance is mostly a watertight check plus a look at one render; the final hero image often needs an external render step; and assembled results are flat lists of named parts rather than structured, editable objects.

This slice addresses the first two failures directly. It does not claim to finish the others.

## Shipped in this slice

### 1. A category contract instead of one more prompt rule

`tim3d_studio(action="reference", topic="wish")` returns a Wish contract with five categories: `general`, `landmark`, `plush`, `mechanical`, and `vessel`. Each category defines:

- defaults that used to be repeated in gallery prompts (scale class, base, exclusions, finish, expected deliverables);
- a fill-in-the-blank prompt template;
- whether the deliverable requires a Sculta solid;
- whether visible NURBS/SubD sources are allowed in the final deliverable;
- what to look for before calling the wish complete.

Category contracts sit in `src/core/wish/categories.ts` and are embedded in the `tim-3d-modeling` skill. They are advisory for modeling and mechanically enforced where possible by WishCheck.

### 2. WishCheck: a read-only acceptance gate

`tim3d_studio(action="check", category=..., prompt=..., path=...)` produces a `tim3d.wishcheck/1` report and optional JSON manifest. It reports:

- visible solids, NURBS surfaces and SubD cages, plus hidden freeform sources;
- source bounds and longest edge (visible solids, NURBS bounds, SubD cage bounds);
- watertightness, non-manifold edges, boundary edges, winding, connected components and degenerate faces for every solid;
- open visible NURBS surfaces and open visible SubD cages;
- whether the current replay accepted an approximate Boolean;
- optional expected document unit and longest-edge target (with a tolerance);
- solid-only delivery readiness (no visible freeform sources and valid solids);
- PASS / WARN / FAIL / INFO items plus a `ready` / `ready-with-warnings` / `blocked` verdict.

WishCheck is document-level. It deliberately does **not** judge likeness, composition, or whether an external finishing step (for example Cycles fur) is present in the GLB. The 3/4 render still has to be inspected by the agent or user; the reference guide tells them to do so.

```text
tim3d_studio action="check" category="landmark" prompt="<original wish>" path="./wishcheck.json"
```

The JSON manifest is written only when `path` is supplied, and the live document, revision history and geometry are never changed. The CLI exposes the same report as `tim3d check`.

### 3. SubD-to-Sculta bridge

`tim3d_subd(action="bake")` turns a semantic SubD cage into a watertight Sculta solid:

- closed cages load their derived mesh directly;
- open cages are solidified using an explicit or automatic thickness;
- tagged and limit-preview cages use the same derived mesh rules as the viewport;
- the source cage stays in the document, hidden by default;
- the generated solid block follows the same strict replay, undo and manifest semantics as the NURBS bake.

This closes the previously documented gap where the workflow guide told agents to bake a SubD cage but the tool surface had no bake action. NURBS and SubD now have a comparable bridge to the solid layer.

### 4. More robust NURBS bake defaults

When NURBS bake is called without a thickness, it now attempts a descending thickness ladder and commits the first watertight result. An explicit thickness keeps its exact value by default; `autoThickness=true` opts into the same retry behavior. Failed attempts are discarded and never enter history. The style of failure that the Sydney Opera House shells exposed — "inverts offset faces / self-intersects" — now produces a usable smaller-thickness fallback when thickness is omitted, or a clear error that carries the failing thickness when it was explicitly requested.

### 5. Automated checks

- `tests/bridge.test.ts`: closed/open SubD bake, explicit NURBS auto-thickness fallback.
- `tests/wish.test.ts`: empty-scene blocking, watertight pass, multi-component warnings, open-NURBS warnings, category solid-only gating, unit/size checks, manifest writing and non-mutation.
- MCP bridge coverage for the new `check` action and SubD bake action.

## Planned next slices

These are intentionally outside the current slice:

1. **A fixed Wish evaluation set.** Build 10–15 versioned wish prompts across the five categories, with a per-item acceptance sheet (expected solids/sources, dimensions, deliverable paths, render evidence, number of tool turns, wall time and human post-processing). Record first-pass and final results. The existing six-wish field report is the starting benchmark; new gallery entries should be covered by generated evidence rather than by manual notes alone.
2. **A finish contract.** Decide explicitly whether a hero render may leave Tim 3D Studio. If it may, require a pipeline label and a reproducible companion recipe. If it must not, add a first-class material/finish stage. In either case, the gallery should make clear when the 3/4 image and the GLB do not have the same surface detail.
3. **Assembly structure and higher-level pattern operations.** Add groups/root objects and object-level transforms, plus instancing, arrays, radial patterns and scatter/noise operations so multi-part objects can be edited and repeated without generating thousands of coordinates by hand. The flat SolidPart list and Sculta expression limits were the most expensive part of the plush and cubie work.
4. **Multi-view visual evidence.** The check cannot see whether the one chosen 3/4 view is hiding a flaw. A standard turnaround (front/back/side) and optional silhouette comparison would make "recognizable" and "assembled correctly" measurable.
5. **Kernel limits that remain real.** NURBS surfaces are still untrimmed tensor-product patches. Sculta boolean approximation can still occur and is surfaced as a warning, not repaired. The Viewport still has the z-fighting limit for coincident decal shells. These are known boundaries, not regressions.

## The rule that every new Wish feature should preserve

A Wish result must be reconstructible from evidence: the category, the model, the acceptance report and the deliverable paths. A nice hero image alone is not an acceptance result, and a rendered finish must not be presented as an asset of the GLB if it is not actually in the GLB.

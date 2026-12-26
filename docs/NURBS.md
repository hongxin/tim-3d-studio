# NURBS in Tim 3D Studio

Tim 3D Studio keeps freeform surfaces as **exact rational tensor-product B-splines** (NURBS), not as an imported or exported mesh. A surface is defined by its degree, knot vectors, control net and strictly positive rational weights. Display meshes, curvature shading and solid bakes are derived from that source.

This page describes the representation, the `tim3d_nurbs` and `tim3d_fit` behaviour, and what the kernel does and does not cover. Coordinates use the document unit (millimetres by default), model space is Z-up, and positions are `[x, y, z]` triples.

## Representation

```ts
interface NurbsSurface {
  degreeU: number;
  degreeV: number;
  knotsU: number[];        // length = U control count + degreeU + 1
  knotsV: number[];        // length = V control count + degreeV + 1
  controlPoints: Vec3[][]; // controlPoints[i][j], i = U, j = V
  weights: number[][];     // positive rational weights, same shape
}
```

- `i` runs over U (rows of the control net), `j` over V (columns).
- A rational surface is evaluated in homogeneous coordinates and divided by the weight. First and second derivatives come from homogeneous derivatives and the rational quotient identities.
- All weights are positive finite numbers. Weights of 1 give a non-rational B-spline surface; non-unit weights give exact conics (for example the circular arcs of a revolution).
- A surface is a single **untrimmed** tensor-product patch. There are no trim curves in the NURBS layer; use Sculta booleans, shells or a bake for trimmed solids.

## Constructors

`tim3d_nurbs(action="create", kind=...)` exposes four constructors.

| Kind | Input | Construction |
| --- | --- | --- |
| `grid` | `grid`: rows of `[x, y, z]`, at least 2×2 | Global tensor-product interpolation through the point grid. U corresponds to rows, V to columns. Chord-length parameters are averaged across the grid; degree is 3 where the grid has at least four rows/columns, otherwise it is clamped to the available count (a 2×2 grid is bilinear). |
| `loft` | `sections`: at least two 3D point lists | Each section is fitted with an interpolating B-spline (degree ≤ 3), resampled by arc length (`vSamples`, 4–64, default 16), then skinned with a shared V basis. U runs across sections. Set `closedSections=true` to append each loop's first point. |
| `sweep` | `profile`: 2D `[x, y]` points; `path`: 3D rail points | The profile is swept along the rail with rotation-minimizing frames, rebuilt into sections and skinned. `pathSamples` is 2–48 (default 16); `vSamples` is 4–64 (default 24); `closedProfile` defaults to true. Profile x maps to the transported normal, profile y to the binormal. |
| `revolve` | `profile`: `[r, z]` points, rotation about +Z | The profile is interpolated (degree ≤ 3). The angular direction is degree 2 with rational quadratic arcs; a full circle is exact. `angleDeg` must satisfy `0 < |angleDeg| <= 360`; default 360. Radii must be non-negative. U follows the profile, V follows the angle. |

Common create options: a unique `name`, `#RRGGBB` color, metallic/roughness/opacity material factors. Coordinates are absolute model coordinates. Use the edit `transform` operation for whole-surface movement, rotation or scaling.

## Editing

`tim3d_nurbs(action="edit", name=..., ops=[...])` applies atomic operations:

- `set_point` — set control point `[i, j]` to a new model-space position.
- `set_weight` — set a positive rational weight at `[i, j]`.
- `insert_knot` — insert a knot in `direction: "u" | "v"` at a value inside the parameter domain, optionally `times`. Knot insertion preserves the geometry exactly and only adds control rows/columns; it must not exceed the degree's multiplicity limit.
- `set_material` — color, metallic, roughness, opacity.
- `set_visible` — show/hide the surface.
- `transform` — whole-surface affine map: optional `translate: [x,y,z]` (last), `rotateDeg: [rx,ry,rz]` (right-handed X then Y then Z), positive `scale: [sx,sy,sz]` (first) and `pivot: [x,y,z]`. The pivot defaults to the control-net bounding-box center; use `[0,0,0]` for the model origin. Knots and weights are unchanged.

Several operations in one call are one transaction and one undo step. A failed operation leaves the document untouched.

## Inspection

`tim3d_nurbs(action="inspect")` reports exact facts from the surface, not from a mesh:

- degree and control-net size, knot multiplicities, rational-weight range and whether the surface is rational;
- area and bounding box;
- Gaussian curvature K and mean curvature H ranges (1/model-unit; signs depend on the normal orientation);
- principal curvature min/max, |k|max, and the tightest sampled principal radius with its model-space location (VDA-style minimum-radius review);
- a world-Z transverse-crown read-out: at each sampled U row it compares the V midpoint with the highest samples on either side and reports the maximum signed center drop, its point and U parameter. Positive means the centerline sits below both sides (a widthwise trough). It assumes a roughly horizontal panel with U along its length and V across its width; it is a design-intent diagnostic, not a formal VDA acceptance threshold;
- continuity at internal knots, sealed/collapsed boundary status and degenerate samples;
- material and visibility.

Display meshes for the viewport, GLB and PNG are tessellated from the same control net. They carry positions, normals, Gaussian K and mean H for shading and diagnostics; they are derived data.

## Analytic craft analysis

`tim3d_nurbs(action="analyze")` is a read-only, whole-document analysis that never tessellates. It returns:

- **Per surface**: degree, control-net size, nonzero knot spans, knot-span range, rational-weight min/max/ratio, open/closed/collapsed boundary status, area, curvature ranges and continuity.
- **Seam graph**: nearest boundary relations between open surfaces, with symmetric G0 distance statistics, G1 oriented normal angles and unoriented tangent-plane angles, and — only when G0 and G1 pass — directional G2 normal-curvature mismatch from the exact second fundamental form.

Defaults: `seamTolerance` is 0.1% of the combined NURBS bounding-box diagonal, `g1ToleranceDeg` is 1, and `samples` is 65. The report includes the maximum boundary-sample spacing and whether it is too coarse for the chosen G0 tolerance. Nearest relations are retained even when they are outside tolerance, so wide untrimmed gaps remain visible. Increase `samples` for long boundaries.

Use `tim3d_nurbs(action="analyze")` for exact curvature and seam continuity. Use `tim3d_ddg` when you want mesh topology, triangle quality, discrete Laplacian or solid-contact diagnostics on derived meshes.

## Silhouette fitting

`tim3d_fit(action="silhouette", name=..., views=[...])` optimizes a live NURBS surface or SubD cage against orthographic silhouette targets.

- Each view supplies `right` and `up` basis vectors, a non-empty list of 2D `targets` in model units, and optional `scale`, `offset` and `weight`.
- For NURBS, the optimizer moves the control net and, with `optimizeWeights=true`, the non-anchor rational weights in log space. `weightAnchor` fixes the weight gauge; `uSamples` and `vSamples` control the display sampling.
- For SubD, the optimizer moves cage vertices using the scheme and display level; it uses the exact subdivision pullback for the objective.
- The optimizer uses analytic gradients and L-BFGS. Silhouette edge sets, visibility signs and nearest-target assignments are held fixed during a run, so this is a local fit, not a renderer or a topology editor.
- The call is a dry run unless `apply=true`; applying commits exactly one undoable revision.

## Baking to Sculta

`tim3d_nurbs(action="bake")` turns a surface into a Sculta solid:

1. Tessellate the exact surface.
2. Weld shared boundaries and seams into one mesh and report boundary/non-manifold edges.
3. Store the welded binary STL as a document asset.
4. For an open sheet, load it and solidify by `thickness`; for a topologically closed sheet (including collapsed poles), load it directly. When thickness is omitted, bake retries a descending thickness ladder until solidify produces a watertight solid and commits only the first success.
5. Add one Sculta block, optionally hide the NURBS source (default true), and keep the source derivable.

Typical failure: a large thickness on a strongly twisted sheet self-intersects under `solidify`. Omitted thickness now falls back automatically; an explicit thickness keeps its value unless `autoThickness=true` is set, and a failed explicit bake reports the failing thickness. The NURBS source is preserved either way; the bake is a derived solid, not a replacement for the parametric surface.

## Kernel map

The NURBS implementation lives in `src/core/nurbs/`:

- `basis.ts` — Cox–de Boor evaluation, knot spans, local basis functions and first derivatives, clamped uniform knots.
- `curve.ts` — rational B-spline curves, exact derivatives, global interpolation, Boehm knot insertion, degree elevation, arc-length sampling and resampling, continuity.
- `surface.ts` — tensor-product evaluation and derivatives, exact knot insertion in each direction, isocurves, Coons construction, ruled construction, validation, Gauss–Legendre area, curvature-based quality, tessellation, seam/collapsed-boundary topology.
- `constructors.ts` — interpolating grids, shared-basis lofts, RMF sweeps, exact rational revolutions, ruled surfaces and iso-curves.
- `craft.ts` — exact parameter/weight facts and the analytic seam graph.

The implementation follows standard published algorithms (Cox–de Boor, Boehm, Oslo-style degree elevation, global B-spline interpolation) and was cross-checked against Zhejiang University computer-graphics course material. No third-party NURBS source code is vendored. The public test suite covers basis identities, exact knot insertion, rational derivatives, curvature, area, tessellation, continuity and fitting gradients.

The kernel also contains degree elevation, Coons patches and ruled surfaces; those three are not yet exposed through the `tim3d_nurbs` action.

## Limits and guidance

- Surfaces are single untrimmed tensor-product patches. Trimmed solids are a Sculta/boolean or bake workflow.
- `.3dm` writes exact NURBS objects; `.glb` writes tessellated geometry. `.3dm` is export-only.
- Closed detection includes both geometric seam closure and collapsed poles; `closedU/closedV` alone are not enough to decide whether a sheet can be baked watertight.
- Exact curvature and seam metrics are only available through the NURBS kernel or `tim3d_nurbs(action="analyze")`. Mesh-based DDG results inherit tessellation and, for Sculta parts, the model-space STL precision.
- Fitting optimizes a local silhouette objective; it does not recover topology, add trims or replace visual review.
- Large thicknesses on baked sheets can self-intersect. The automatic ladder only changes the thickness when it is omitted or when `autoThickness=true`; always inspect the resulting solid before export.

For the full per-operation parameter list, open the embedded reference from an agent turn:

```text
tim3d_studio(action="reference", topic="nurbs")
```

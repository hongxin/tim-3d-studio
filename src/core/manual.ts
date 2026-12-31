/** On-demand reference texts returned by `tim3d_studio(action="reference")`. */

import { wishGuideText } from './wish/categories.js';

export const WORKFLOW_GUIDE = `# Tim 3D Studio workflow

You are working in a live 3D document shared with the user's Studio tab.
All tim3d_* tools in this Session operate on that one document and every
successful mutation is one undo step.

Quick-start "wish" mode
A short, plain-language wish (for example "帮我建个塑料魔方，尽量逼真，单位 mm")
is a complete brief. Treat it as one-shot: do not ask follow-up questions,
do not ask the user to confirm dimensions, materials, render or export, and
do not require a second message.

- Assume the document unit when the user does not state one; keep stated units
  (typically mm).
- Pick a realistic size and sensible defaults. Common anchors: Rubik's cube
  57 mm (3x3x3); die 16 mm; mug about 350 ml, 80 mm diameter and 95 mm tall;
  LEGO 2x4 brick 31.8 x 15.8 x 9.6 mm.
- "Realistic / 逼真 / 像真的" means: correct proportions, rounded or beveled
  edges where a real object has them, seams and part breaks, small real-world
  details, plausible colors and materials, watertight solids, and a clean 3/4
  studio render. A Rubik's cube should show its 27-cubie breakdown, gaps and
  six-face colored stickers; a mug should show its handle and wall thickness.
- A named finish is an acceptance test, not just a material parameter. If the
  wish says 釉面 / glazed / glossy / polished / chrome / glass, the delivered
  PNG must visibly show that finish: a bright white body and a clear specular
  highlight for porcelain glaze, reflections for metal, translucency for
  glass. Open the rendered PNG and verify it; if it reads flat gray or matte,
  adjust the material, lighting or camera and render again. Matte means matte.
- Pick the kernel from what the deliverable must be: Sculta for watertight
  solid parts, mechanical objects, print-ready toys and multi-part assemblies;
  NURBS for exact revolved or lofted surfaces and vessels; SubD for smooth
  organic surfaces kept as editable cages. A closed organic toy or printable
  figure is a solid: build it with Sculta (voxel-remesh/smooth is fine) or bake
  the SubD cage into a watertight Sculta solid; do not hand back an open SubD
  surface for a closed toy. Name the final parts and say which kernel you chose.
- For a vessel, start from a silhouette, not a generic lathe bulb. The built-in
  Tidal Vessel study is the reference for a quiet, continuous profile: use its
  silhouette (or a supplied reference silhouette) as the revolve/fit target,
  add the ink base and brass ring when the design calls for a plinth, and give
  the piece a name and a one-line story. Do not stop at a random bulb when the
  wish asks for a vase.
- Keep research short: the size anchors above are usually enough. Use at most
  one quick reference for an unfamiliar standard, state the assumption and
  build; do not stall on external PDFs, LDraw files or multi-pass layouts.
- Check WT=ok and NM=0 and the overall dimensions before finishing. If a tool
  or validation fails, fix it and retry; do not hand the error back as a
  question.
- Deliver by default without being asked: one 2048 px 3/4 studio PNG, one 2048 px
  labeled F/R/B/L turnaround review PNG and a GLB export. For solid-only
  objects, add STEP or STL when useful. Do not quietly
  ship a 1024 px hero; if a lower resolution is unavoidable, say so.
- Finish with a short plain-language report: what you made, the main
  dimensions, parts and materials you chose, the validation result, and the
  render/export paths. State the assumptions; do not end with a question.
- Before modeling a product-grade wish, load \`tim3d_studio(action="reference", topic="wish")\`
  and choose the closest category template. Use its defaults for size, base,
  exclusions and expected deliverables unless the user overrides them.
- Before finishing, run \`tim3d_studio(action="check", category=..., prompt=...,\n  finishStage=..., finishNote=..., renderPath=..., multiviewPath=..., exportPath=...)\` (WishCheck).
  Treat FAIL as unfinished; include every WARN and its cause in the report. The
  check also says whether the scene is ready for solid-only formats and whether
  the declared render/export files exist and are fresh. When the host can read
  a supplied multi-view PNG, WishCheck also runs a structural review-sheet
  check and verifies the embedded Studio view plan (ordered views, labels,
  document revision and a pixel-bound SHA-256 digest). When a verified plan
  matches the current document identity/revision/unit, it also re-renders the
  sheet from the live session and compares decoded pixels, adding a model-match
  check. A missing or invalid plan is advisory in the report; dataset v2.1
  requires a verified labeled F/R/B/L turnaround. Unstamped external images
  still need visual review.
- Ask only if the object is truly ambiguous and a wrong guess would be
  unusable. Otherwise choose the common interpretation and move on.
- Do not reset or replace existing geometry in the document unless the user
  asked you to.

Recommended loop
1. Inspect before changing: \`tim3d_studio(action="inspect")\`. If the
   document has design intents, also call
   \`tim3d_intent(action="inspect")\` and treat active intents as protected
   design boundaries, not as suggestions to satisfy after the fact.
2. Choose the kernel per intent:
   - Organic / double-curved surfaces, profiles, vessels, sails: tim3d_nurbs.
   - Arbitrary-topology or seamless subdivision forms when tim3d_subd is available: Catmull-Clark/Loop cages.
   - Mechanical parts, gears, booleans, shells, threads, print-ready solids: tim3d_solid.
3. Name every final part. Reuse its name when modifying it. Keep helper
   variables local with a leading underscore in Sculta code.
4. After an edit, read the returned geometry facts (WT, NM, area, K range,
   bbox). Fix errors immediately; strict Sculta failures roll back.
5. Render or export only when the geometry is valid. The user sees the
   Studio immediately, so do not render just to check syntax.
   For a final ray-traced still, export the document as a POV-Ray scene
   (\`tim3d_studio(action="export", format="pov", ...)\`) and render it with
   external POV-Ray 3.8. The Studio PNG is an interaction preview, not the
   finish stage. Load \`tim3d_studio(action="reference", topic="finish")\` for
   the scene/camera/lighting/tessellation contract and the finish evidence
   requirements; the plugin never invokes POV-Ray itself.
6. Finish with absolute file paths and a one-line description of the form.

Rules of thumb
- Coordinates use the document unit (usually mm) and are Z-up.
- Never add units("mm") to Sculta unless it matches the document unit; the
  studio rejects unit changes inside a scene.
- Use tim3d_nurbs for real freeform control: interpolate through points,
  loft sections, sweep a profile, or revolve an [r,z] profile. Control nets
  remain exact and editable (points, weights, knot insertion).
- Use tim3d_solid with Sculta-Pipe for watertight polyhedral solids. The
  bridge operation bakes a NURBS sheet to a watertight Sculta solid.
- Use tim3d_studio(action="reference", topic="sculta") for the official
  Sculta-Pipe reference, and topic="sculta:deform" etc. for advanced topics.
- For repeated parts and multi-part assemblies, use Sculta's native scene
  structure: group(), inst() shared-mesh copies, array/pattern_linear/radial,
  move/rot/scale and deterministic rand scatter. Load
  tim3d_studio(action="reference", topic="assembly") before writing hundreds
  of coordinates; inspect reports the resulting groups and shared meshes.
- After creation, edit base-part group membership with
  \`tim3d_studio(action="setSolidGroup", part=..., group=...)\`; use
  \`group=""\` to return a part to the scene root.
  \`tim3d_studio(action="renameGroup", from=..., to=...)\` renames a group path and
  its descendants for base Sculta parts and literal \`inst()\` instance nodes:
  base \`group()\` assignments are appended and \`inst()\` \`group=\` arguments are
  rewritten in place. Move only direct instance nodes between groups with
  \`tim3d_studio(action="moveInstances", from=..., to=...)\`, which rewrites the
  literal \`group=\` of the generating \`inst()\` call. Non-literal \`group=\`
  expressions remain rejected.
  \`tim3d_studio(action="setGroupPivot", group=..., pivot=...)\` sets a group's
  export pivot/origin without changing its members; \`pivot="origin"\` clears
  the override, while \`"center"\`, \`"base"\` or a world point \`[x,y,z]\` set it.
- For detail of the latest freeform, call tim3d_nurbs(action="inspect"); its
  report includes exact K/H ranges, principal-curvature extrema and the
  tightest sampled principal radius.
- For quantitative derived-mesh checks (topology, quality, discrete curvature,
  Laplacian residuals and Sculta contact lint), use tim3d_ddg(action="inspect")
  when available. It is read-only. Load tim3d_studio(action="reference",
  topic="ddg") for its conventions and current limits.
- For semantic arbitrary-topology surfaces, use tim3d_subd when available and
  load tim3d_studio(action="reference", topic="subd") for the cage format,
  display levels and current limits.
- For object-level movement, rotation or scaling of a NURBS surface or SubD
  cage, use that tool's edit op transform (pivot defaults to the control-net
  bounding-box center). These are undoable source edits; Sculta scene groups
  and transforms remain separate. Native base-part membership is edited through
  setSolidGroup, group naming through renameGroup, group pivots through
  setGroupPivot, and direct instance moves through moveInstances; inst() group
  expressions that are not literal strings remain manual source edits.
- For NURBS surface-craft and inter-surface continuity diagnostics, use
  tim3d_nurbs(action="analyze"): it is read-only and reports exact degree,
  span, rational-weight, closed/collapsed-boundary facts plus an analytic seam
  graph with G0, G1 (oriented and tangent-plane angles) and G2 directional
  normal-curvature checks. Nearest boundary relations remain visible even when
  they are outside tolerance; compare readings with the design target rather
  than treating the craft hints as hard gates.
- To fit a live NURBS surface or SubD cage to supplied 2D orthographic silhouette
  targets, use tim3d_fit(action="silhouette"): it is dry-run by default; set
  apply=true to commit one undoable revision. Targets and camera right/up/scale/
  offset are in model units; silhouette edge/visibility/nearest assignments are
  locally fixed.
- When the user approves a design boundary (\"keep the wheel arch\", \"hood
  centerline rise at most 5 mm\", \"minimum radius at least 0.97 mm\"), record it
  with \`tim3d_intent\` before further geometry work. A geometry change that
  would violate an active intent is rejected before commit. If the user later
  approves that trade, explicitly revise or retire the intent with a note, then
  retry the geometry. Never try to route around the gate by deleting a surface,
  hiding a feature or editing the saved JSON. Load
  \`tim3d_studio(action="reference", topic="intents")\` for the exact feature,
  probe and approval vocabulary.
`;

export const INTENT_GUIDE = `# Tim 3D design-intent guide

The design-intent layer answers a different question from geometry validation:
which recorded boundary must this revision preserve, and who approved changing
it? It prevents a past decision from being reversed silently by a later
geometry edit.

The core loop
1. Define named semantic features first.
2. Add active intents that reference those stable ids.
3. Inspect: \`tim3d_intent(action="inspect")\` lists features, intents and the
   current PASS / SOFT-VIOLATION / HARD-VIOLATION / ERROR report.
4. Edit geometry normally. Every candidate is preflighted against active
   intents whose target surface actually changes. A violation blocks the commit
   before the live document or history changes.
5. If the user approves the trade, call \`tim3d_intent(action="revise", id=...,
   note=...)\` (or \`retire\`) first, then retry the geometry edit. The note is
   required and stored with actor and time. There is no geometry-side bypass.

Named feature
\`tim3d_intent(action="defineFeature", name="front_arch_lip", surface="body",
axis="u", at=0, from=0.72, to=0.82)\`
- A feature is a surface iso-line. axis="u" means the line runs along U at fixed
  V=at; axis="v" means it runs along V at fixed U=at.
- at/from/to are normalized [0,1] parameters of the exact NURBS domain, not
  control-point indices. from may be greater than to; that direction defines
  start and end for profile metrics.
- Features reference surfaces by stable id internally and survive surface
  renames. Remove a feature only when no active intent references it. Retired
  intents may keep historical references; reactivating one (or changing its
  requirement) after its target surface/feature is gone is rejected.

Probes and requirements
- \`{kind:"surface-min-radius", surface:"body"}\` with metric minRadius.
- \`{kind:"feature-profile", feature:"hood_centerline", coordinate:"z",
  samples:101}\` with metrics min, max, start, end, rise, localMaxima,
  localMinima, centerDrop. rise = max − start. centerDrop is available only for
  a V-line feature; it is the lower of the two half maxima minus the midpoint.
- A requirement is {metric, atMost?, atLeast?}; at least one bound is required.
  Bounds use the document unit except localMaxima/localMinima, which are counts.
  Requirements are closed ranges (\`atLeast <= value <= atMost\`).

Example: protect a hood centreline
\`\`\`
tim3d_intent(action="defineFeature", name="hood_centerline",
  surface="asteria_body_v2", axis="u", at=0.5, from=0.648, to=0.884)
tim3d_intent(action="add",
  title="No full-width hood U arch",
  kind="soft",
  statement="The hood centreline rise from cowl to front-arch peak stays <= 5.2 mm.",
  rationale="User rejected a full-width longitudinal arch.",
  probe={kind:"feature-profile", feature:"hood_centerline", coordinate:"z", samples:101},
  requirement={metric:"rise", atMost:5.2})
\`\`\`

Gate and explicit approval
- An active intent is a gate. In this first slice both hard and soft intents
  block a violating geometry candidate; kind remains a design-governance label.
  A hard violation is intended as an invariant; a soft one is intended as a
  preference that may be traded, but only through an explicit, audited revision.
- When blocked, the error lists the violated intent(s), candidate value and
  required range. The live document and history remain untouched.
- A planar surface has infinite minimum radius; a zero-area/collapsed surface
  has no defined minimum radius and is a probe error, never a passing value.
- Initial intent creation may record a baseline without an approval note;
  revise/retire are the audited approval events. If the user has not confirmed
  a baseline trade such as a lowered wheel-arch lip, say so in the rationale
  and ask before treating it as a settled approval.
- To approve a trade, mutate the contract first:
  \`tim3d_intent(action="revise", id="dint_...", requirement={metric:"rise",
  atMost:9}, note="User accepted 8.5 mm rise in round 4")\`
  then retry the geometry edit. Retiring an intent also requires a note.
- Adding a new intent that the current geometry does not yet satisfy is allowed:
  it records the target. Any later geometry edit on its target surface must
  satisfy it or explicitly revise it.
- Changing title/statement/kind/rationale with revise also requires a note;
  probe identity cannot be changed in place. Retire/re-add to retarget a probe.

First-slice limits
- Features are surface iso-lines, not arbitrary regions; probes are NURBS
  surface min-radius and exact sampled iso-line profiles. Solid/clearance,
  SubD cages, control-net bands, texture and region clearance probes are future
  work.
- Surface min-radius uses the exact surface-quality sampler (5 samples per knot
  span), not a proof of the global minimum; use a margin appropriate for the
  design stage.
- Both hard and soft intents currently require an explicit revision or
  retirement before a violating commit. Inline per-edit waivers are not yet
  implemented.
- The gate only checks active intents whose target surfaces actually changed.
  It does not block title, material or unrelated-part edits, and it is skipped
  by explicit design-ledger revisions. Undo/redo remain the user's ways to
  revisit earlier revisions.
`;

export const NURBS_GUIDE = `# Tim 3D exact NURBS guide

All inputs are in the document unit, model space is Z-up. Positions are
[x,y,z]; profiles for sweep/revolve are [x,y] / [r,z] pairs.

CREATE (tim3d_nurbs action="create")
- kind="grid": grid = rows of [x,y,z] (at least 2×2). Interpolating tensor-product B-spline
  surface (degree 3 where the grid allows). Chord-length averaged parameters.
- kind="loft": sections = array of 3D point lists (≥2 sections, ≥2 points
  each). Each section is fit with an interpolating B-spline, resampled by
  arc length, then skinned with a shared V basis. U runs across sections.
  Set closedSections=true to append the loop closure; vSamples=8..64.
- kind="sweep": profile = [x,y] points; path = [x,y,z] points. The profile
  is swept with rotation-minimizing frames and skinned. U runs along the
  rail, V around the profile. closedProfile defaults to true.
- kind="revolve": profile = [r,z] points, angleDeg 0<|a|<=360 (default
  360). Rotation is about +Z; full circles are exact rational quadratic
  arcs, not sampled. U follows the profile, V is the angle.
- Common: name (required, [A-Za-z_][A-Za-z0-9_-]*, unique), color (#RRGGBB),
  metallic/roughness/opacity. Coordinates are absolute; use the edit op
  transform (below) to move, rotate or scale the whole control net.

EDIT (tim3d_nurbs action="edit", name=..., ops=[...])
- op="set_point": i,j (0-based control indices), point=[x,y,z].
- op="set_weight": i,j, weight (finite >0). Weights are rational.
- op="insert_knot": direction="u"|"v", value (inside the parameter
  domain), times (optional). This preserves geometry exactly and adds
  control points. Do not exceed the degree's multiplicity.
- op="set_material": color/metallic/roughness/opacity.
- op="set_visible": visible=false|true.
- op="transform": optional translate=[x,y,z] (applied last),
  rotateDeg=[rx,ry,rz] (degrees, right-handed X then Y then Z), positive
  scale=[sx,sy,sz] (applied first), pivot=[x,y,z] (default: control-net
  bounding-box center). This is an exact affine map of the control net;
  knots and weights are unchanged.
- Several ops in one action are atomic and one undo step.

READING RESULTS
- Net dimensions are (U count)×(V count). Indices i∈[0,U-1], j∈[0,V-1].
- area is model-unit². Gaussian K and mean H are 1/model-unit; signs depend
  on the surface normal. closedU/V show geometric seam closure. continuity
  is spline continuity at internal knots (C^p-m).
- Use action="inspect" to get the exact quality report before/after edits;
  Gaussian K, mean H, principal-curvature/minimum-radius and a world-Z
  transverse-crown read-out are included. The crown read-out compares the V
  midpoint with the highest samples on both sides at each sampled U; positive
  center drop means the middle sits below both sides. It assumes a horizontal
  panel with U along the panel's length and V across its width; it is a
  design-intent diagnostic, not a fairness test.

BAKE (tim3d_nurbs action="bake")
- name, thickness (model units), solidName optional, hideSource default true.
- A welded tessellation of the surface is handed to Sculta:
  open sheets use | solidify(thickness); closed sheets use load().
- The result is a watertight Sculta part for booleans, shelling, STEP/STL/
  3MF, and further solid modeling. The NURBS source is preserved (hidden).
- Large thickness can self-intersect; lower it if Sculta reports that. When
  thickness is omitted the bake searches a small decreasing-thickness ladder by
  default; with an explicit thickness, set autoThickness=true to opt into that retry.

ANALYZE (tim3d_nurbs action="analyze", seamTolerance?, g1ToleranceDeg?, samples?)
- Read-only Craft Graph. Whole-document action; omit name. No geometry,
  revision, history or tessellation is changed.
- Per-surface facts: degree, control-net size, nonzero span count and knot-span
  range, rational-weight min/max/ratio, open/closed/collapsed boundary status,
  area, curved-sampling ranges and continuity.
- Seam graph: boundary partners are found from exact boundary samples. Each
  relation reports symmetric G0 distance stats, G1 both oriented normal angle
  and unoriented tangent-plane angle, and — only when G0 and G1 pass — G2
  directional normal-curvature mismatch from the exact second fundamental form.
  G0 distance uses nearest-point 1D refinement; G1 uses both directions.
- Defaults: seamTolerance = 0.1% of the combined NURBS bbox diagonal;
  g1ToleranceDeg = 1; samples = 65. The report also states the maximum boundary
  sample spacing and whether it is coarser than 2× the G0 tolerance. Increase
  samples for long edges and fine seam work. A large geometric gap cannot be
  repaired by surface smoothing; trim/stitch or rebuild is required.
- The graph intentionally retains the nearest relation per open boundary even
  when outside tolerance, so wide untrimmed gaps (case07) remain visible.

LIMITS
- Surfaces are untrimmed tensor-product rational B-splines. There is no
  trim-curve editing here; use Sculta booleans/shells for trimmed solids.
- The tool does not expose degree elevation or Coons construction; the
  kernel has them internally. Ask for them in a future iteration.
`;

export const DDG_GUIDE = `# Tim 3D read-only mesh / DDG guide

\`tim3d_ddg(action="inspect")\` extracts model-space triangle meshes and
reports half-edge topology, components, Euler characteristic/genus, closed and
manifold status, boundary/non-manifold counts, triangle quality, discrete
Gaussian K and mean curvature H, cotan Laplacian residuals, and Sculta
inter-part contact lint. Optional \`name\` and \`source\`
("nurbs"|"subdivision"|"sculta") filters select one part or one kernel. It also compares open boundary polylines
across parts: boundary-to-boundary minimum gap, closest points, unoriented
normal angle, and the fraction of boundary vertices near the other boundary;
plus a sample-based boundary-to-surface report (unique boundary vertices and
edge midpoints against every other part's triangles).
It is strictly read-only: geometry, revision, history and source semantics do
not change.

How the derived mesh is built
- Sculta solids: one binary STL per named part from the replayed session, in
  the document unit and model space. Parts are never welded to each other.
  STL is Float32, so coordinates and derived curvature inherit that precision.
- Subdivision surfaces: the derived display-level triangle mesh, using the
  same crease/corner/semi-sharp tags as the viewport. It is a Float32 display
  mesh and is not a watertight solid.
- NURBS surfaces: a welded tessellation of each surface, in model space. The
  default tessellation density applies. Seam and collapsed-pole duplicates are
  welded and unreferenced vertices are removed. This mesh is derived, not the
  exact NURBS source.
- Each part is analyzed independently; cross-part Sculta contact data comes
  from Sculta's lint graph, not from welding the meshes.

Conventions
- Vertices/triangles are in document units. Discrete K and H have units
  1/unit and 1/unit; compare them only within the same tessellation and unit.
- The cotan stiffness uses L_ij = -(1/2)(cot alpha + cot beta); L*1 = 0.
- H is |L p| / (2 A_i) with barycentric vertex area A_i.
- Gaussian K is (2pi - sum angles)/A_i at interior vertices and (pi - sum
  angles)/A_i at boundary vertices. Gauss-Bonnet residual is reported only for
  closed manifold meshes. Summary statistics in the tool text include interior
  (non-boundary) vertices only; the core fields retain boundary values for
  diagnostics. Boundary/non-manifold K/H are diagnostic, not exact.
- \`closed\` means no boundary edges; \`manifold\` also checks non-manifold or
  inconsistent edges, bow-tie vertices and combinatorial degeneracy.
- Sliver threshold for reporting: triangle quality < 0.1 (normalized to 1 for
  equilateral) or minimum angle < 5 degrees. Zero-area and topological counts
  are reported separately.

Boundary seam / boundary-to-surface report
- For each pair of parts that have open boundaries, the tool computes the
  minimum distance between their boundary polylines, the closest point pair,
  the angle between unoriented normals there, and the fraction of each part's
  boundary vertices within tolerance of the other boundary.
- Separately, \`boundaryToSurface\` tests every open part's boundary samples
  (unique boundary vertices plus edge midpoints) against all triangles of each
  other part. It reports minimum distance, closest point pair, unoriented
  normal angle, fraction of boundary samples near the target, and the sample
  count. When a target is closed, manifold and consistently oriented, it also
  classifies each boundary sample by generalized winding number (inside,
  outside or ambiguous) as an inward/outward side test. It still does not
  infer intended adjacency or create a trim/seam graph. Closed shells have no
  boundary samples and are covered by Sculta contact lint.
- The optional seamTolerance is in document units. If omitted, it is 0.1% of
  the combined scene bounding-box diagonal; the report labels the source. It
  only determines candidate flags and boundary coverage, not the reported
  minimum gap. For precise CAD checks, pass an explicit tolerance.
- Optional containment=true adds a bounded solid-to-solid vertex-sample report.
  It considers only closed, manifold, winding-consistent parts, classifies up
  to 64 vertices per source by generalized winding number and reports
  inside/outside/ambiguous counts for both directions of each unordered pair.
  It is a sample diagnostic for nested/overlapping solids, not a Boolean
  containment graph, inside/outside fill, CSG operation or trim/adjacency
  inference.
- Closed manifold parts have no boundary seam pairs. Use the Sculta lint lines
  for solid-to-solid contact. Distances and normal angles are tessellation-
  dependent.

Limits of the current P0
- It analyzes derived part meshes, not a trimmed NURBS seam graph. Cross-part
  distances use boundary-to-boundary polylines and sample-based
  boundary-to-surface sampling (vertices + edge midpoints) and winding-based
  inside/outside side counts for closed targets, plus optional bounded
  solid-to-solid vertex containment sampling; Boolean containment graphs,
  inside/outside fills, intended-adjacency/trim graphs and
  cage/exact-limit-level SubD semantics are later work. SubD is analyzed through its derived display-level mesh and
  participates in the seam reports. Use the Sculta lint lines for solid contact
  information.
- It does not repair, smooth, remesh, trim or stitch. Those must be explicit
  derived operations with lineage, never a silent analysis side effect.
- It does not output per-vertex fields in the tool text. Those fields exist in
  the core result for future UI/export/optimization consumers.

Use exact \`tim3d_nurbs(action="inspect")\` for NURBS analytic curvature and
\`tim3d_studio(action="inspect")\` for the live scene summary. Re-run
\`tim3d_ddg\` after edits when seams, assembly contacts, curvature spikes or
Laplacian quality are the concern.
`;

export const SUBD_GUIDE = `# Tim 3D semantic subdivision-surface guide

\`tim3d_subd\` creates, edits, inspects and deletes face-vertex control cages.
The smooth subdivision surface is derived non-destructively; the cage remains
the semantic source. Coordinates use the document unit and Z-up.

CREATE (\`action="create"\`)
- \`name\`, \`scheme\` ("catmull-clark" by default, or "loop"), \`vertices\` as
  [[x,y,z], ...] and \`faces\` as index loops [[i,j,k,...], ...].
- Catmull-Clark accepts arbitrary n-gons (after one step all faces are quads);
  Loop requires a triangle cage.
- The cage must be a manifold-with-boundary: every edge is used by one or two
  faces, interior edges have opposite winding, boundary vertices have exactly
  two boundary edges, and no vertex has a bow-tie/multi-fan link. Zero-length
  edges and zero-area faces are rejected. Multiple components and boundary
  loops are allowed.
- \`displayLevel\` 0-4 (default 2) is a non-destructive preview refinement level.
  Level 0 renders the cage with simple polygon fans; use levels >= 1 for smooth
  display. Limits: 32,000 cage vertices/faces; estimated display faces <= 300,000.
- \`limitPreview\` (boolean, default false) requests exact limit projection for the
  Studio viewport and derived snapshot. Closed tagged cages use refined crease/
  corner rules; open tagged cages fall back to display refinement with a warning.
- Optional material: \`color\` (#RRGGBB), \`metallic\`, \`roughness\`, \`opacity\`.
- Optional crease/corner tags: \`creaseEdges\` as [[i,j], ...] (infinitely sharp
  edges), \`semiSharpEdges\` as [{edge:[i,j], sharpness:n}, ...] with finite
  n>0, and \`corners\` as vertex indices. Interior vertices with one incident
  sharp edge are darts (smooth vertex rule), two use the cubic crease rule, and
  three or more act as automatic corners; explicit corners stay fixed. Finite
  sharpness blends edge and vertex rules and decays toward smoothness;
  semi-sharp boundary edges are rejected. Semi-sharp tags are persisted in the
  SubdPart.
- Example cube cage: 8 vertices and 6 quad faces; each face loop must be
  oriented consistently.

EDIT (\`action="edit"\`, \`name\`, \`ops=[...]\`)
- \`set_point\` with \`i\` and \`point=[x,y,z]\`: move one cage vertex. Topology is
  unchanged; the edited cage is revalidated (including zero-area checks).
- \`subdivide_cage\` with \`levels\` 1-2: uniformly refine the semantic cage
  (a one-level refinement is the usual way to add local loop/control rows for
  support-loop editing). The subdivision limit surface is preserved, tags
  propagate, and displayLevel is reduced by the same number of levels (clamped
  at 0). Cage size limits still apply.
- \`insert_ring_loop\` with \`edge=[i,j]\`: insert one edge loop by cutting an
  all-quad ring. Closed rings return a closed loop; open rings (including ones
  seeded on a boundary edge) return an open loop ending at boundary ring edges.
  Optional \`offset\` (strictly 0..1, default 0.5) positions the new loop between
  the ring's two rails; optional \`flip\` swaps which rail is offset zero (use
  it to place support loops near a chosen side). The new loop can still be
  moved with set_point. Non-quad rings are rejected.
- \`set_creases\` with \`edges=[[i,j], ...]\`: replace infinitely sharp crease tags.
- \`set_semi_sharp\` with \`semiSharpEdges=[{edge:[i,j], sharpness:n}, ...]\`:
  replace semi-sharp tags. \`set_corners\` with \`corners=[i,...]\`: replace
  corners. Empty lists clear the corresponding tags. Existing and new tags are
  validated in the same transaction.
- \`set_display_level\` with \`level\` 0-4.
- \`set_limit_preview\` with \`limitPreview\` true/false.
- \`set_material\` with color/metallic/roughness/opacity.
- \`set_visible\` with \`visible\`.
- \`transform\` with optional \`translate=[x,y,z]\`, \`rotateDeg=[rx,ry,rz]\`,
  positive \`scale=[sx,sy,sz]\` and \`pivot=[x,y,z]\` (default: cage
  bounding-box center). Applies scale, X/Y/Z rotation, then translation in
  model space; topology and tags are preserved.
- Operations in one call are atomic and one undo step. Creation and edits are
  ordinary document revisions; undo/redo works.

INSPECT
\`action="inspect"\` without \`name\` lists SubD objects; with \`name\` reports cage
vertices/edges/faces, boundary loops, components, Euler characteristic/genus,
closed status, face-type/valence topology notes, derived display counts,
material and timestamps. The display mesh and topology lint are derived; they
are not stored as source geometry.

LIMIT PROBE
- \`action="limit"\`, \`name\`, and a cage \`vertex\` index evaluate the exact smooth
  limit position, tangents and winding-oriented unit normal for that cage
  vertex using the native midpoint/limit masks. Boundary vertices use the
  one-sided boundary masks; interior vertices use the cyclic masks. This is a
  textual per-vertex probe; use the per-part \`limitPreview\` mode for a viewport
  limit preview. Crease, semi-sharp and corner tags are rejected by this probe
  because the direct limit masks are untagged; the display/refinement path still
  applies those tags, and closed tagged limit preview uses a refined tag-aware path.

CAGE TOPOLOGY NOTES (Polycount-informed)
- Catmull-Clark regular interior valence is 4; Loop regular interior valence is
  6. Triangles/n-gons are legal in a Catmull-Clark cage, but the first
  refinement introduces extra extraordinary vertices; quad-dominant cages make
  loop flow and pole placement more predictable.
- Poles/extraordinary vertices are not errors. Place them intentionally, away
  from high-deformation and high-visibility areas when possible; avoid
  unintended 6-valent poles (especially at mirror seams or squeezed loops).
- Build primary form and topology before detail. Localise density and detail to
  silhouette/curvature/deformation needs; use support loops or crease/semi-sharp
  edges for hardness rather than indiscriminately adding loops.
- Crease/semi-sharp tags are geometry decisions; smoothing groups and vertex
  normals are separate shading/interchange concerns.

DISPLAY AND EXPORT
- Visible SubD objects appear in the Studio viewport and \`.glb\` export from
  their derived mesh. \`.3dm\` writes that mesh as a Rhino Mesh (not a native SubD
  object). PNG preview rendering includes it. The SubD \`limitPreview\` per-part
  mode projects display vertices through exact limit geometry in the viewport/
  snapshot (the Inspector exposes the toggle). Smooth and closed tagged cages use
  exact limit rules; open tagged cages fall back to display geometry with a
  warning. For PNG render/export,
  \`tim3d_studio\` also accepts \`limitPreview: true\` as a global preview override.
- STEP/STL/OBJ/3MF/SVG remain Sculta-solid formats and refuse visible SubD or
  NURBS surfaces; hide those sources or use GLB/3DM.

LIMITS OF THIS P0
- Infinite and semi-sharp crease/corner tags are supported and affect the
  derived display/export mesh. Darts and automatic 3+ crease corners are
  followed. Exact smooth limit positions and interior limit normals are in the
  core; boundary limit normals use one-sided Catmull-Clark/Loop crease tangent
  masks. These limit masks do not yet include crease/semi-sharp tags; \`tim3d_subd
  action="limit"\` exposes per-vertex smooth limit probes, and \`limitPreview\`
  exposes a viewport/PNG limit preview for smooth and closed tagged cages; open
  tagged cages and boundary-crease limit masks remain unsupported. Native Rhino
  SubD exchange and direct NURBS patch conversion are not yet exposed.
- DDG inspection can analyze the derived SubD mesh (source="subdivision");
  it is the display-level triangle mesh, not the exact limit surface.
- Cage topology changes, face editing and trim/boolean operations on SubD are
  not implemented; delete and recreate the cage for topology changes.
- The derived mesh is an approximating smooth surface; use
  \`tim3d_subd action="bake"\` to convert a closed cage directly or an open cage
  with a solidify thickness into a watertight Sculta solid. The source cage
  stays editable and is hidden by default.
`;

export const TOOL_SUMMARY = `tim3d_solid: run transactional Sculta-Pipe blocks in the live document.
tim3d_nurbs: create/edit/inspect/analyze/bake exact rational NURBS surfaces.
tim3d_studio: inspect, setSolidGroup, renameGroup, setGroupPivot, moveInstances, reference, render,
export (including render-ready POV-Ray scenes), check, undo/redo/reset.
tim3d_fit: dry-run or apply silhouette-target fits to live NURBS surfaces and SubD cages.
tim3d_ddg: read-only topology, curvature, Laplacian and contact diagnostics on derived meshes.
tim3d_subd: create/edit/inspect/delete semantic Catmull-Clark/Loop subdivision cages.`;

export const WISH_GUIDE = wishGuideText();

/** Offline POV-Ray finish handoff; Studio preview remains an interaction tool. */
export const FINISH_GUIDE = `# Tim 3D offline finish guide

The Studio renderer is the fast interaction preview. A final ray-traced still
is a separate, explicit stage. This plugin can export a render-ready POV-Ray
3.8 scene (\`.pov\`) from the same GLB geometry; it does not bundle or invoke
POV-Ray.

## When to use

Use the finish export when the model shape and material intent are already
accepted and you need better light transport for the final image. POV-Ray
adds area-light soft shadows, recursive reflection/refraction, Fresnel and
radiosity. Do not present the Studio PNG as a ray-traced result, and do not
present a POV-Ray render as part of the GLB. WishCheck's \`finishStage\` is
\`external\` (or \`mixed\` when both kinds of finish are relevant).

The POV scene is derived from the current unified GLB: visible NURBS are
tessellated, SubD uses its derived/display mesh, and solids keep their native
groups/instances in solid-only scenes. It is not a second editable source of
truth; re-export after any geometry or material change.

## Export

- Tool: \`tim3d_studio(action="export", format="pov", path=..., pov={...}, tessellation={...})\`.
- CLI: \`tim3d export <session> --format pov --out scene.pov [--tessellation 16,16,512]\` plus the POV options below.
- Studio menu: exports a default \`.pov\`. Use the CLI/tool for interiors and explicit lighting/camera control.

\`.pov\` is a POV-Ray scene file, not a PNG. The default conversion adds a
grounded three-point studio rig and an auto-framed camera. The scene is
self-contained and parseable by POV-Ray 3.8; the generated SDL is both an
intermediate and a reproducible record.

POV options:
- \`width\`, \`height\` affect camera aspect and vertex-fit framing only; they are
  not written as render resolution. Pass the same \`--width\`/\`--height\` to
  POV-Ray.
- \`fov\`, \`azimuth\`, \`elevation\`, \`margin\` control the auto camera.
- \`floor\` defaults true. Set \`floor=false\` for room/building interiors that
  already contain their own floor and walls. \`floorColor\`, \`floorReflection\`
  and \`floorRoughness\` tune the studio ground.
- \`background\` is a sRGB \`#RRGGBB\` or \`#RRGGBB,#RRGGBB\` (top,bottom) sky.
- \`rigScale\` scales the three studio lights; walls can occlude the rim light, so
  interiors often need 1.2-2.0. \`radiosity\` defaults true; \`quality\` selects
  the preview/final area-light sample preset.
- \`extraLights\` adds POV point lights. Coordinates are POV metres and linear
  RGB, not document units or sRGB. Use them for practical lamps and to replace
  light that the GLB cannot encode.
- \`glassIor\` applies to transparent meshes that are closed and consistently
  oriented. Thin or open sheets only get alpha transparency.
- \`tessellation\` is available for GLB and POV exports only and applies to that
  export; it does not change the interactive Studio snapshot. Use
  \`16,16,512\` (or higher only if needed) for final NURBS stills. SubD detail
  follows the document display level, and boxes/solids do not benefit.
- \`inspection\` selects an automotive surface-inspection finish for POV:
  \`zebra\` reflects broad light bands, \`reflection-lines\` reflects narrow
  lines, and \`off\` is the default. \`inspectionMaterials\` limits which opaque
  materials become mirrors (empty means all opaque materials);
  \`inspectionCount\` controls the band count (2..96) and \`inspectionAxis\`
  selects the stripe normal axis (\`x\`/\`y\`/\`z\`). Use a black background and
  \`floor=false\` for a clean mirror study. These are raytraced reflection
  studies of the derived GLB mesh, not exact NURBS isophotes.

## Render externally

Run a POV-Ray 3.8 build on the generated scene, with the same dimensions:

\`\`\`
povray +Iscene.pov +Ofinal.png +W1600 +H1000 +FN +Q9 +A0.015 +AM2 +R5
\`\`\`

\`+Q9\` is required for reflection, refraction and radiosity. Use a coarser
antialiasing threshold while iterating, then render final at the target
resolution. Keep the \`.pov\`, render log, final PNG and any review sheet
alongside the export. POV-Ray is AGPL-3.0-or-later; invoking it as an external
process is fine, but do not inline its source into this plugin.

## Evidence and limits

- The POV camera is auto-framed from the exported geometry, not the live
  Studio viewport camera. It has no explicit look-at camera option yet.
- The GLB carries material factors, not PBR textures/UVs, emissive lights or
  the document's conceptual light rig. POV's classic finish is an
  approximation of glTF metallic-roughness.
- For a building/room with opaque outer walls, the auto camera can land
  outside and see only walls. Use a task-specific bridge or a future explicit
  room camera/light stage; the default studio scene is intended for objects
  and product-style shots. \`floor=false\` and \`extraLights\` are necessary but
  not sufficient for every architectural interior.
- NURBS are approximated by the exported mesh; raising tessellation improves
  silhouettes/shading but does not make exact NURBS intersection.
- After rendering, record the evidence with
  \`tim3d_studio(action="check", finishStage="external", finishNote="POV-Ray 3.8 ...", renderPath=..., multiviewPath=..., exportPath=...)\`.
  A finished render is separate from the GLB asset and must not be claimed as
  mesh content.`;

/** Automotive surface-quality review and Class-A-style inspection guide. */
export const SURFACE_QUALITY_GUIDE = `# Surface quality and automotive Class-A review

Exterior "class A" is not just a seam-continuity label. Practices from Alias,
VRED and the VDA 4955 (GCMA) data-quality guideline combine exact geometric
continuity, curvature fairness, minimum radius, reflection/highlight flow and
downstream mesh quality.

## Review ladder

1. **Exact NURBS structure** — \`tim3d_nurbs(action="analyze")\` for degree,
   control-net spans, rational weights, open/closed boundaries and G0/G1/G2
   seam relations. Use \`tim3d_nurbs(action="inspect")\` for exact K/H ranges,
   principal-curvature min/max, the tightest sampled principal radius and the
   world-Z transverse-crown read-out.
   \`tim3d_nurbs(action="inspect")\` reports the radius and its model-space
   location; a low radius is a concrete place to inspect, not a substitute for
   the design intent.
2. **Reflection study** — POV export with \`inspection="reflection-lines"\` or
   \`"zebra"\`. Select the target paint/body materials only, use a black
   background and \`floor=false\`, and try at least two stripe axes
   (\`inspectionAxis="x"\`, then \`"y"\` or \`"z"\`). Keep camera, light rig,
   tessellation, stripe count and stripe axis identical for before/after
   comparisons.
   - \`reflection-lines\` is the closest quick analogue of studio light strips.
     Lines that pinch into tight loops, cross abruptly or change character at a
     seam are inspection targets.
   - \`zebra\` shows broad reflected bands; aligned bands across a joint are the
     usual quick continuity read, but the bands are view-dependent and do not
     prove G2.
   - Isophote and exact highlight-line tracing are industry methods but are not
     yet generated by Tim 3D. Do not claim them from a zebra/reflection render.
3. **Curvature fairness** — inspect K/H/principal extremes and the surface's
   control polygon. Exact G2 continuity still allows local curvature spikes;
   VDA 4955 explicitly checks curvature analysis and surface waviness. Where
   warranted, fair a localized control-net region in U and V while pinning
   boundaries, then compare min radius, K/H variation and shape deviation.
   A global Laplacian pass is not automatically a repair: it can erase design
   intent and moves the surface away from its original loft.
4. **Downstream mesh** — \`tim3d_ddg(action="inspect")\` for boundary and
   non-manifold edges, components, sliver triangles, triangle quality and
   curvature outliers. A nominally smooth NURBS patch can still tessellate
   badly near tight curvature or open trims.
5. **Scene integration** — separate glass, roof, trim and panel overlays must
   be reported as separate parts. Gaps at intentional panel interfaces are not
   NURBS seams and must not be compared as if they were G2 joints.

## Industry anchors

- Autodesk Alias class-A modeling: G0/G1/G2 baseline plus Surface Continuity,
  Model Check and highlight evaluation.
- Autodesk VRED Surface Analysis: isophotes, highlight lines, reflection lines
  and curvature shading, with exact NURBS curvature information.
- Siemens NX VDA 4955/GCMA check: degree, minimum curvature radius, curvature
  analysis and waviness, positional/tangent/curvature continuity, patch size
  and count, geometric duplicates, self-intersections, unused/tiny elements
  and degenerate corners.
- Onshape zebra stripes: reflections of a striped environment; aligned stripes
  across edges are the visual continuity cue.
- Highlight-line tracing and direct highlight-line modification are active
  automotive surface-quality research topics; they are the basis for a future
  exact, view-independent highlight mode.

## VDA-style mapping in this toolchain

Implemented today: degree/net and span facts; exact K/H and principal
curvature; minimum sampled radius with location; open/closed/collapsed
topology; G0/G1/G2 seam relations; degenerate samples; tessellation slivers,
triangle quality and manifold checks; a world-Z transverse-crown diagnostic;
optional POV reflection-line/zebra studies.

Not yet a complete VDA 4955 audit: patch-size/count acceptance, trim-curve and
self-intersection checks, duplicate/tiny-element audits, draft/manufacturing
checks, and exact highlight/isophote generation. Treat the report as a design
review, not a manufacturing certificate.

## Workflow that matches the car-body study

1. Record the exact baseline (K/H, principal radius, area, seam facts, mesh
   slivers).
2. Render body-only reflection lines on a black studio, target the body
   paint material, and compare two stripe axes.
3. Locate the worst radius and the matching parameter/control rows.
4. Fair a bounded region; do not pin the fairing to a score alone. Track shape
   deviation, area and boundary preservation.
5. Re-bake and re-cut the exported shell. Re-check watertightness/manifoldness
   and mesh quality; render the same inspection view again.
6. Report before/after numbers with their measurement method and residual
   limits.

## Design intent and the transverse-crown read-out

Fairness and continuity checks can all pass on a surface that is smooth but
wrong for its role. \`tim3d_nurbs(action="inspect")\` therefore also reports a
world-Z **transverse crown** read-out: at each sampled U row it compares the
V midpoint with the highest samples on either side. Positive center drop means
the V midpoint is lower than both sides, i.e. a trough across the width.

Use it as a design-intent question, not an automatic reject:

- For an exterior hood, roof or rear deck, a large positive center drop is a
  review trigger. Inspect a plan view and a low-elevation front/rear view
  before changing curvature; the trough may be an intended engine-bay or
  cockpit shelf exposed to the exterior by mistake.
- Keep semantically different longitudinal profiles separate. A low
  centerline under a bubble canopy (cockpit/engine cover) is not a hood or
  tail-deck crown. The Asteria 60 generator used the same \`center_k\` table
  (documented as the low shelf under the canopy) for the whole body, while
  \`crown_k\` rose at the wheel arches. The result was a ~9.7 mm center trough
  at front and rear axles; G2 seams, K/H ranges and minimum radius all passed.
- Fix the section intent before fairing local curvature. Fairing the trough
  only makes the wrong section smoother.
- After changing a cap, re-fit stripes/trim/glass as normal offsets and
  re-measure their clearance; the overlay is part of the exterior.

The read-out is world-Z and assumes a roughly horizontal panel with U along
its length and V across its width. For rotated parts, state the expected
direction or use explicit section plots. It is not a VDA 4955 acceptance
criterion.

## Plan-view and top-cap checks (lesson from the Asteria 60 hood/rear deck)

Do not judge fairness from a single 3/4 hero view. A top/plan reflection-line
view plus one low-elevation view exposes alternating ridges and local
longitudinal humps that a hero view hides. Minimum radius and G2 checks can
pass while the control net still has a repeated W profile across V (several
highs and lows between the shoulder columns).

For a top cap:

- inspect the V profile and U centerline explicitly in several cross-sections;
- keep the shoulder/wheel-arch columns fixed and fair only the cap interior;
- remove V ridges first, then decide whether U humps are design features or
  unintended; a low-pass on U has a real shape cost, so report it;
- if stripes, trim, glass or other overlays sit above the cap, re-fit them as
  normal offsets after changing the cap, and re-measure their clearance. The
  base surface is not the whole exterior;
- a repeated z-extrema count across sections is a useful design comparison
  but not a formal VDA waviness threshold.`;

/** Native Sculta scene structure for repeated and grouped parts. */
export const ASSEMBLY_GUIDE = `# Tim 3D assembly guide

Complex products should be assemblies, not coordinate dumps. Tim 3D keeps Sculta's
native scene structure: group roots, mesh-sharing instances, arrays and transforms.
Edit that structure in the Sculta block or the membership/pivot/instance/translation/rotation/scaling
actions; Studio and WishCheck surface it as evidence.

## Repeat before writing coordinates

- \`part | array(n, step=(dx, dy, dz))\` or \`pattern_linear\` repeats geometry inside one
  Sculta part. Use it for studs, fins, ribs, balusters and window mullions.
- \`part | pattern_radial(n, r=, axis=z)\` (or \`radial\`) repeats around an axis.
- \`inst(part, at=[(x,y,z), ...], name="tile", group="roof/panels")\` creates
  mesh-sharing copies. The source part remains a part; delete it intentionally if
  the copies are the whole assembly.
- Scatter with deterministic \`rand(i, seed)\` and a list comprehension:
  \`pebbles = sphere(3, at=[(70*rand(i,1), 40*rand(i,2), 0) for i in range(24)])\`.
- Placement: \`move(x,y,z)\`, \`rot(rx,ry,rz)\`, \`scale(sx,sy,sz)\`, \`on(base)\`,
  \`align(axis, min|center|max, value)\`.

Example roof:
\`\`\`sculta
tile = box(20, 14, 3, z0=0) | bevel(top, 0.6) | mat("tile", color=(0.56, 0.24, 0.16))
inst(tile, at=[(0,0,0), (22,0,0), (44,0,0), (0,16,0), (22,16,0), (44,16,0)], name="tile", group="hall/roof")
\`\`\`

## Groups and roots

- \`part | group("desk/monitor")\` nests the part under a GLB parent path.
- \`group("desk/monitor", ["stand", "screen"], pivot="base")\` assigns existing parts.
- Use a clear tree such as \`car/body\`, \`car/wheels\`, \`roof/panels\`; keep member
  names unique. The source part and a group can intentionally share a name.
- \`tim3d_studio action="inspect"\` reports groups, shared meshes and each group's
  world origin; the Studio Objects tab has an Assembly section with membership
  and pivot controls.
- For group origins/pivots and export details, load
  \`tim3d_studio action="reference" topic="sculta:scene"\`.

## Editing membership after creation

- \`tim3d_studio(action="setSolidGroup", part="lid", group="desk/cover")\` appends
  a native \`group(...)\` block for one named Sculta base part. Use \`group=""\`
  to return the part to the scene root. The CLI form is
  \`tim3d group <session> <part> --group <path>\`.
- \`tim3d_studio(action="renameGroup", from="desk", to="case")\` renames a group
  path and all descendants for base parts and literal \`inst()\` instance nodes,
  preserving suffixes (\`desk/cover\` becomes \`case/cover\`). Base \`group()\`
  assignments are appended and matching \`inst()\` \`group=\` arguments are
  rewritten in place. The CLI form is
  \`tim3d rename-group <session> <from> <to>\`. Non-literal \`group=\` expressions
  are rejected.
- \`tim3d_studio(action="setGroupPivot", group="desk/cover", pivot="base")\`
  sets the group origin/pivot without changing membership. Use \`"origin"\` to
  clear an override, \`"center"\` or \`"base"\` for descendant-bounds anchors, or
  \`[x,y,z]\` / \`"x,y,z"\` for an explicit world point. The CLI form is
  \`tim3d group-pivot <session> <group> --pivot origin|center|base|x,y,z\`.
  This works for groups containing instance nodes too, because the appended
  \`group(path, [], pivot=...)\` call carries no membership changes.
- Sculta's last \`group()\` call wins, so rewriting membership never duplicates
  a base part. Each tool/CLI/Inspector edit is one undoable revision and remains
  visible as a normal Sculta block.
- The Inspector's solid detail exposes a Group selector and a New group...
  form. The Assembly section can rename any group with mesh nodes inline;
  literal \`inst()\` \`group=\` arguments are rewritten alongside base
  \`group()\` assignments.
- \`tim3d_studio(action="moveInstances", from="hall/roof", to="hall/tiles")\`
  moves the instance nodes that sit directly in the source group. It rewrites
  the literal \`group=\` argument of their generating \`inst()\` calls in place
  (adding one when the call was at the scene root), leaving all other source
  text unchanged. All copies from those calls move together, base parts keep
  their groups, and an old group disappears when it has no base parts or child
  groups left. Use \`""\` for the scene root as source or target. The CLI form
  is \`tim3d move-instances <session> <from> <to>\`.
- The Inspector Assembly row for a group with direct instance nodes has a Move
  instances action (the overlapping-squares icon) with an inline target field.
  It moves only that group's direct instance nodes; child groups are not
  included. Root instances can be moved with the tool or CLI. Inline rename
  applies to any group with mesh nodes, including instance-bearing groups.
- Instance calls whose \`group=\` is a non-literal expression are not rewritten
  automatically; rename rejects the edit if such a call would leave instance
  nodes behind. The rewritten source and added group block are one undoable
  edit.
- \`tim3d_studio(action="translateGroup", group="hall/roof", by=[0,0,10])\`
  translates every base part and instance node in the group subtree. Base parts
  are moved by one appended \`part = part | move(dx, dy, dz)\` block; instance
  nodes rewrite literal \`inst()\` \`at=\` expressions (list, list-comprehension,
  variable-list and single-tuple forms). The candidate is replayed and each
  scene node's geometry center and group path are checked before one undoable
  commit. Sibling groups stay put. The CLI form is
  \`tim3d translate-group <session> <group> --by x,y,z\`. Group pivot
  definitions are not rewritten: center/base origins follow the moved geometry
  while explicit origins keep their coordinates.
- The Inspector Assembly row has a Translate action (four-way arrow) with
  X/Y/Z fields. It moves the group and its descendants, not sibling groups.
- \`tim3d_studio(action="rotateGroup", group="rig/frame", rotateDeg=[0,0,90])\`
  rotates the base parts in a group subtree around the group's current origin,
  using Sculta's X-then-Y-then-Z degrees. Instance-bearing subtrees are rejected.
  One appended block wraps each member in move-to-origin, rotate and move-back,
  and the candidate is replay-checked before commit. The CLI form is
  \`tim3d rotate-group <session> <group> --rotate x,y,z\`. Group pivot definitions
  are not rewritten.
- The Inspector Assembly row has a Rotate action for base-part-only groups with
  θX/θY/θZ fields.
- \`tim3d_studio(action="scaleGroup", group="rig/frame", scale=[2,1,1.5])\`
  scales the base parts in a group subtree around the group's current origin.
  Factors are positive uniform or per-axis; the CLI form is
  \`tim3d scale-group <session> <group> --scale factor|x,y,z\`. Instance-bearing
  subtrees are rejected. One appended block wraps each member in move-to-origin,
  scale and move-back; replay checks centers and membership. Group pivot
  definitions are not rewritten.
- The Inspector Assembly row has a Scale action for base-part-only groups with
  sX/sY/sZ fields (default 1).
- A rename does not recreate group \`pivot=\` overrides on the new path.
  moveInstances also leaves source-path pivot overrides behind; if the target
  group is new, set its pivot afterwards (an existing target keeps its own
  pivot). Group translation moves subtree geometry but does not move explicit
  group origins. Rotation and scaling are available for base-part-only subtrees
  around the current group origin; rotation/scaling of instance-bearing
  subtrees and freeform membership remain open.

## Delivery and current limits

- WishCheck reports assembly groups, mesh nodes, instance nodes and shared meshes
  separately from the named base-solid count. Its overall bounds use all visible
  scene mesh nodes, including instances.
- GLB export keeps Sculta's native group and shared-mesh hierarchy when only
  solids are visible. Visible NURBS/SubD sources force the flattened unified GLB
  for now; that export carries a warning.
- NURBS and SubD controls are still outside the Sculta scene tree. Whole-part
  affine transform is available through each guide's edit \`transform\` op, but
  freeform instancing/repetition and freeform group membership are not exposed.
- The Inspector edits base-part membership, renames group paths (including
  literal-instance groups), sets group pivots, moves literal-inst() instance
  membership and translates group subtrees and rotates/scales base-part-only
  group subtrees. Non-literal group expressions, rotation/scaling of
  instance-bearing subtrees, explicit group-origin movement and freeform
  membership remain Sculta code/API work. The 3DM export creates flat Rhino
  groups named by full group path, adds each solid mesh to every ancestor
  group, and writes
  a matching nested Rhino layer tree (one layer per path segment, objects on
  their deepest group layer); Rhino groups cannot nest. Ungrouped and freeform
  objects stay on the default layer.
`;

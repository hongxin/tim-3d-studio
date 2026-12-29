# Asteria 60 — NURBS master, cut body, hinged doors and a flat-12

*A 1:8 1960s endurance GT concept built in Tim 3D Studio. The exact 43×15
NURBS body master is preserved hidden; the visible exterior is a 0.05 mm
NURBS-derived Sculta shell with a real cockpit opening and separately hinged
doors. The cabin has been lowered 14 mm, and the rear bay now carries a
flat-12 engine, a low gearbox and a driver's pedal box.*

> **中文摘要：** Asteria 60 现在的完成版先把车轮/车架干涉修干净，再把 NURBS 车身母版转成可切割的 Sculta 车身壳，真正切出座舱开口和左右两片可开启车门；座舱整体下沉 14 mm，补上三踏板、水平对置 12 缸发动机、低位变速箱和门铰链。随后对前后轮拱肩部做了受约束局部光顺，车身最小主曲率半径由 **0.394 mm** 提升到 **0.973 mm**；第二轮把引擎盖/后盖顶面的反复横脊改为单谷光顺并重建贴花；第三轮追到横向凹陷的根因——生成脚本把“座舱气泡下低顶板”的中心线用于整条车身，而轮拱处翼子板高线又独立抬高——新增 world-Z 横向冠高检查，并把外露前后盖中心抬到翼子板峰下约 **2.6 / 4.3 mm**（全局最大值 5.5 mm 位于有意保留的座舱罩下低顶板）。第四轮发现第三轮让中心线跟着局部翼子板峰走，形成了车长方向的全宽拱起；在保证肩部曲率的前提下把翼子板峰净降 **5.9 / 5.7 mm**，中心线 U 向抬升由 **9.8 mm 降到 4.8 mm**，全局横向冠高降到 **3.72 mm**，最小主曲率半径保持 **0.980 mm**。代价是轮拱上沿随翼子板下移约 **3 mm**（轮胎径向净空仍约 6 mm）。当前文档包含 **11 个精确 NURBS 曲面（车身母版隐藏，10 个可见）、135 个全部水密的 Sculta 实体、0 个 SubD**；当前 Studio 文档标题为 **Asteria 60 — 1:8 Endurance GT Study**。车轮包络检查中，125 个非车轮零件均未进入轮胎/轮辋/轮毂体积。它仍是展示模型，不是可注册上路的量产车。

![Asteria 60, warm dark studio hero](asteria60-hero-dark.png)

![Asteria 60, driver's door open in the light studio](asteria60-doors-open.png)

*Note: the primary hero is the current fourth-pass body. The doors-open,
cutaway, rear-dark, chassis and underside pack renders were captured during
the structural pass; the later shoulder, top-cap, crown-intent and
fender/top-surface passes are documented below and are what the current
exports contain.*

## At a glance

| | |
| --- | --- |
| Scale / axes | 1:8 design study; mm, Z-up, front +X |
| Body | 43×15 exact NURBS master (hidden); visible cut shell **530 × 229.81 × 84.67 mm** |
| Wheelbase / tires | **325 mm** wheelbase; tires **Ø 86 mm** |
| Overall, doors closed | **553 × 237.57 × 142.37 mm** including mirrors and aero |
| NURBS | **11 exact surfaces** — body master, canopy, roof, A-/C-pillars, headliner, three stripes; 10 visible in GLB |
| Supporting solids | **135** watertight Sculta parts; all `WT=ok NM=0` |
| Subdivision surfaces | none |
| Surface quality | minimum sampled principal radius **0.980 mm** (was 0.394 mm; crown pass 0.973 mm); body-mesh slivers **362** (was 536); minimum triangle angle **3.0°** (was 2.2°); world-Z transverse center drop **9.79 → 3.72 mm global** (exposed hood **2.39 mm**, exposed tail **3.18 mm**); hood centerline U rise **9.8 → 4.8 mm**; fender crest **−5.9 / −5.7 mm**; wheel-arch upper lip **−≈3 mm** with **≈6 mm** tire radial clearance |
| Glass | transparent tinted canopy `#2A3A42`, opacity 0.18; separate opaque roof panel and stripe |
| Cockpit | real cut opening; lowered 14 mm; two bucket seats, harnesses, dashboard, three gauges, wood-rim wheel, console, gear lever, roll hoop with reconnected stays, extinguisher, fixed inner door cards |
| Doors | **two separate shell doors**, leather liner skins, seam tubes, chrome pulls, four chrome hinge barrels; hinged groups with front-edge pivots |
| Engine bay | flat-12 with red cam covers, central plenum and 12 intake trumpets, pulley, two header bundles; low gearbox and bellhousing; three driver pedals |
| Chassis / aero | flat floor with full-depth wheel apertures, strakes, splitter, diffuser with fins, wheel-house liners, double wishbones, coilovers, calipers, rear axles |
| Finish | external POV-Ray 3.8; primary images 1600 × 1000, supporting views 1400 × 900 |
| Exports | `.3dm` 2.00 MB — 11 exact NURBS including the body master + 135 solid meshes; `.glb` 4.09 MB — 10 visible NURBS + 135 solids |

## Surface-quality pass

An automotive-style review (VDA-style minimum-curvature-radius check plus
reflection-line inspection, documented in [Surface quality](../../SURFACE_QUALITY.md))
found that the body master was internally C2 but carried a very tight local
curvature radius at the front wheel-arch shoulder: **0.394 mm**. This is the
geometry behind the pinched reflection loops in the mirror-body diagnostic.

The shoulder band around both arches was refaired in 22 control rows × 8
columns (176 of 645 control points), with boundary rows/columns fixed. The
exact NURBS scan then reports:

- minimum principal radius **0.394 → 0.973 mm** (+147%);
- Gaussian K range **[−0.06246, 0.04545] → [−0.02466, 0.02342]**;
- mean H range **[−1.26673, 0.40070] → [−0.51584, 0.26801]**;
- shape deviation **0.469 mm RMS** over a 501×201 parameter grid;
- derived body mesh: **536 → 329 slivers**, minimum angle **2.2° → 2.7°**
  (15,520 vertices / 30,528 triangles; one open manifold component).

The master was then re-baked at 0.05 mm and re-cut into the same shell, two
doors and liners; the final live document is 11 NURBS + 135 watertight solids,
0 SubD. The wheel-arch boundary and all body-mounted hardware were kept.

![Front wheel-arch shoulder before and after](asteria60-surface-quality-before-after.png)

![Full car before and after refairing](asteria60-surface-quality-full-car-before-after.png)

Body-master reflection studies, same camera and 12 stripe bands:
[before](asteria60-surface-quality-before-body.png) ·
[after](asteria60-surface-quality-after-body.png).

### Top-cap refinement: hood and rear deck

A second, view-specific review (plan/top reflection lines plus a direct
inspection of the control-net rows) found a separate defect in the top cap.
Across the hood and rear deck, the V-direction control profile repeated a
pattern of `j4/j6/j8/j10` highs and `j5/j7/j9` lows. This produced several
longitudinal ridges with valleys between them. In addition, the U direction had
local centerline humps over the front and rear wheel-arch stations. Neither
problem showed up as a seam or minimum-radius failure: the body was C2 and its
minimum radius still met the previous target.

The top cap was refaired in two steps, without touching the fender/shoulder
columns `j4` and `j10`:

1. for each U row, replace the two interior V columns on either side of the
   centreline by a parabola passing through the fender shoulders and the
   centreline control point, removing the alternating V ridges; then
2. low-pass the five top columns (`j5…j9`) along U with a Gaussian
   `σ = 1` control row, reducing the longitudinal `x≈152` and `x≈−173` humps.

This changed 215 of 645 control points. On 13 sampled hood/rear-deck
cross-sections, local z extrema dropped from **22 to 0**. The surface moved
**0.956 mm RMS / 5.23 mm max** relative to the shoulder-faired body; body area
went from 163,172.60 to **162,773.08 mm²** and total NURBS area to
**248,495.42 mm²**. The NURBS body still bakes to a watertight 0.05 mm shell;
the body mesh remains 15,520 vertices / 30,528 triangles with **329 slivers**
and **2.7°** minimum angle. Minimum principal radius remains **0.973 mm** at
the wheel-arch shoulder.

The hood and tail stripe overlays were authored against the previous top
shape; their normal clearance was not constant (**0.46–1.02 mm** in the
measured samples). Both were rebuilt as **0.85 mm normal offsets** of the
refaired body. After that pass the measured centerline clearance was
**0.55–1.36 mm**; after the crown-intent pass below it is **0.70–0.94 mm**
(hood) and **0.58–1.03 mm** (tail). The overlays are still sparse-row
interpolations (13×3 and 8×3); denser stripe rows would be the next
refinement. No solid names, groups, hinges, interior parts or wheels changed.

![Top-cap refair, hood and tail, normal paint](asteria60-top-refair-before-after.png)

![Top-cap refair reflection-line comparison](asteria60-top-refair-reflection-before-after.png)

![Top-cap cross-sections and centerline before/after](asteria60-top-refair-sections.png)

This was a local class-A fairing, not a full body-resolution redesign: the
fenders remain the higher shoulder feature, the roof/glasshouse overlays are
still separate, and the hood/rear-deck center was still allowed to sit below
the fender crests. The third pass revisits that last assumption.

### Crown-intent correction: centerline vs fender crown

The two earlier passes made the top measurably smoother, but they left a
wide widthwise valley. A later review of the hood and rear deck called it
too deep for an industrial exterior. The cause was in the source section,
not in the local curvature:

- The body generator (`.qa/asteria60/tools/generate_body.py`) built every
  section from two independent longitudinal height tables: `center_k`
  (documented "the low body shelf under the bubble canopy") and `crown_k`
  (the fender crown). At the front wheel arch `x≈152` the key values are 92
  and 100 mm; at the rear arch `x≈−173`, 95 and 100 mm. The interior top
  columns interpolate between those two heights; the fitted body's measured
  center drop is 9.8 mm at the front and 9.2 mm at the rear.
- At most other x the crown-to-center difference is only 1–2 mm; the two
  deep spots sit exactly over the wheel arches. The low-shelf semantics were
  correct under the canopy, but they had been applied to exposed hood/tail
  sections as well.
- The second pass optimized local ridges and U-direction humps and
  explicitly allowed the center to be lowered/flattened. Neither G2 nor the
  sampled local-extrema count contains a sign test for "should the center be
  below both flanks?", so the clean single valley passed.

The exact NURBS inspection now includes a world-Z `transverseCrown` read-out
(`maxCenterDrop`, position, U); it compares the V midpoint with the highest
samples on either side at each sampled U. The pre-fix body reads **9.79 mm**
at `x≈152.13`; this read-out would have flagged the defect directly. The
generator root cause and the full reasoning are in
[Surface quality](../../SURFACE_QUALITY.md), section 3.5.

The correction keeps the fender/shoulder columns (`j4`, `j10`), wheel-arch
boundaries and side silhouette fixed. It raises only the exposed interior top
(`j5…j9`, 215 of 645 control points) toward a shallow target: center 2.0 mm
below the local fender crest, with a smooth 2–4 mm transition. The region
under the glass canopy is deliberately left alone because the base
body-to-canopy gap is only about 0.22 mm there. The body was re-baked at 0.05
mm, cut and grouped again, and the two stripes were regenerated as 0.85 mm
normal offsets.

| Metric | Before this pass | After this pass |
| --- | ---: | ---: |
| `transverseCrown` global max | 9.790 mm at x≈152.13 | **5.538 mm at x≈−150.1 (under canopy)** |
| Exposed hood center drop | 9.83 mm | **2.60 mm at x≈150** |
| Exposed tail center drop | 9.20 mm | **4.30 mm at x≈−161.1 (just behind canopy rim)** |
| Body NURBS area | 162,773.08 mm² | **163,549.56 mm²** |
| Total NURBS area | 248,495.42 mm² | **249,439.16 mm²** |
| Body shell bbox | 530 × 229.81 × 89.9 mm | **530 × 229.81 × 90.33 mm** |
| Shape deviation vs before (501×201) | — | **RMS 1.57 mm / max 7.65 mm** |
| Minimum principal radius | 0.973 mm dense scan | **unchanged** |
| Body mesh slivers / min angle | 329 / 2.7° | **329 / 2.7°** |
| Stripe center gap | 0.55–1.36 mm | **0.70–0.94 mm hood / 0.58–1.03 mm tail** |

The exposed center drop is now a shallow single valley rather than the
obvious 9.8 mm trough, and the side silhouette, wheel arches and fender
shoulders are unchanged. This is a compromise, not a complete production
resolution: the global maximum remains 5.5 mm on the intentional low shelf
under the canopy, and the tail still has a 4.3 mm residual at the canopy
edge. Removing those would require moving the canopy rear edge / glasshouse
or lowering the local fender crown, not further fairing of the body top.

![Crown-intent correction, front/rear/top before and after](asteria60-crown-pass-before-after.png)

![Crown-intent correction sections and center-drop profile](asteria60-crown-sections.png)

### Fender-peak and longitudinal-band correction

The crown-intent pass fixed the sign of the V section (`C < F`) by solving
`C(x) = F(x) − 2 mm` at every exposed station. That introduced a second logic
defect: the centerline inherited every local fender peak. At `x≈149` the
centerline rose from 87.3 mm at the cowl to 97.1 mm over the front arch and
fell again; every longitudinal sample had the same full-width maximum. The
"transverse trough" and the "hood arch" were therefore two views of the same
coupled height tables. The new `transverseCrown` metric could see the first
but not the second.

The fourth pass assigns the five interior top columns an explicit semantic
role before fitting: `j7` center spine, `j6/j8` inner valleys, `j5/j9`
A-pillar→headlamp shoulder ridges, `j4/j10` fender crests. The V target is a
zero-slope Hermite chain `C → C−0.8 → C+0.8 → F`; the centerline is lowered
independently in U (5.0 mm at each wheel station; front σ=20 mm, tail σ=15 mm)
and the fender crests are lowered with σ=20 mm. 597 of 645 body control
points changed. The center spine is now a local crown above two inner valleys;
the A-pillar→headlamp bands are raised shoulders, not local maxima, because
the fender is still higher.

The requested 4–5 mm crest drop exposed a geometric limit that is not a
fairing problem. At the tail arch the fender crest was only ~7 mm above the
wheel-arch edge; lowering only the top compressed the shoulder band to 1–2 mm
and drove the exact minimum principal radius from **0.973 to ~0.09 mm**. The
final state (A5) therefore moves the wheel-arch upper lip down with the fender
(`j0/j1`, `j13/j14` by ~3 mm) and adds a local U/V shoulder fairing. The
wheel-arch opening is tighter than in the crown-intent state, but the tire
radial clearance remains ~6 mm and the exact minimum radius is **0.980 mm**.
This is the one side-profile change in this pass.

The rear wheel-house liners are trimmed under the lowered tail; the front
liners did not need trimming. The body shell is re-baked and re-cut, doors,
liners and both stripes are regenerated, and the closed GT remains 11 NURBS
surfaces / 135 watertight Sculta solids.

| Metric | Crown-intent | Final (A5) |
| --- | ---: | ---: |
| `transverseCrown` global max | 5.538 mm at x≈−150.1 | **3.723 mm at x≈−150.5 (under canopy)** |
| Exposed hood max center drop | 2.60 mm at x≈150 | **2.39 mm** |
| Exposed tail max center drop | 4.30 mm at x≈−161.1 | **3.18 mm at canopy edge** |
| Hood centerline U rise (x=88→149.4) | 9.82 mm | **4.81 mm** |
| Tail centerline U rise (x=−160→−179.7) | 4.34 mm | **2.66 mm** |
| Fender crest, front / tail | 99.73 / 99.92 mm | **93.80 / 94.22 mm (−5.93 / −5.70)** |
| Wheel-arch upper lip, x≈152 / x≈−173 | 90.00 / 93.00 mm | **86.87 / 90.06 mm (≈−3 mm)** |
| Body-to-tire radial clearance | 10.1–11.4 mm | **6.0–6.2 mm** |
| Exact minimum principal radius | 0.9726 mm | **0.9798 mm (inspect 0.995)** |
| Exact K / H ranges | K [−0.02465, 0.02338]; H [−0.51584, 0.21207] | **K [−0.02827, 0.02374]; H [−0.51271, 0.12843]** |
| Body NURBS area | 163,549.56 mm² | **162,325.81 mm²** |
| Total NURBS area | 249,439.16 mm² | **248,151.67 mm²** |
| Body shell bbox | 530 × 229.81 × 90.33 mm | **530 × 229.81 × 84.67 mm** |
| Shape deviation vs crown-intent (501×201) | — | **RMS 1.90 mm / max 6.19 mm** |
| Body mesh slivers / min angle | 329 / 2.7° | **362 / 3.0°** |
| Stripe centerline gap (hood / tail) | 0.70–0.94 / 0.58–1.03 mm | **0.66–1.25 / 0.76–1.07 mm** |

The result is a shallower V trough but not a zero one (2.39 mm hood, 3.18 mm
tail), a halved U arch (9.8 → 4.8 mm hood, 4.3 → 2.7 mm tail), and lower
fender peaks at legal shoulder curvature. These goals still trade against
one another: keeping the center close to the fenders while avoiding a
longitudinal arch requires either a further fender/arch lowering or a higher
cowl/windshield. The 43×15 V grid also still has only five interior top
columns; true local A-pillar ribs would require inserting V control rows.

![Fender/top-surface pass before and after](asteria60-fender-pass-before-after.png)

![Fender-pass sections and longitudinal profiles](asteria60-fender-sections.png)

The four-round decision history is now also an executable regression: the
seven-intent contract and A4/A5 replay fixture are described in
[Design intent layer](../../INTENTS.md). The fixture catches the A4 radius and
transverse-drop failures before commit and requires explicit arch-lip intent
approvals before A5 can be accepted.

The live A5 document itself is bound to a seven-intent baseline as well; all
seven currently pass. The two arch-lip intents record the current 86.5 / 89.5 mm
boundaries after the fourth-pass ≈3 mm lip move. Their rationale states that this
is a baseline rather than a retroactive claim of separate user approval for that
trade.

## Structural pass: clearance, real openings and engine

The structural pass started from a complete exterior, clear glazing and a full
cockpit tub, but one where the cockpit and doors were still overlays. It corrected the chassis
clearance and turned the cockpit and doors into real geometry:

1. **Wheel clearance.** The floor's wheel apertures were cut only through the
   lower half of the 4 mm floor, leaving a 2 mm skin across each tire. The
   undertray was rebuilt with full-thickness apertures. Brake discs and
   calipers moved inboard into the gap between rim and upright, and the
   suspension stub axles were removed from the wheel-hub volume. The final
   mesh-sample scan reports **0 hits** for all 125 non-wheel parts against the
   tire, rim and hub envelopes.
2. **A bakeable body.** The rear wheel-arch shoulder contained an S-shaped
   NURBS control fold. Its six affected shoulder rows were locally smoothed on
   both sides, reducing the body's curvature spread from
   **K ∈ [-1.287, 1.894]** to **K ∈ [-0.062, 0.049] mm⁻¹**. The body could then
   be baked to a watertight shell; the 893 sliver triangles reported on the
   previous body tessellation dropped to **536**, with minimum angle improving
   to **2.2°**.
3. **Real openings, separate doors.** The NURBS-derived shell was cut for a
   full cockpit opening and two door apertures. Two door shells were extracted
   from the same shell, fitted with dark leather liners, seam tubes, chrome
   handles and hinge barrels, and grouped for rotation. The NURBS body master
   remains hidden in the Studio document after its shoulder smoothing.
4. **A deeper cockpit.** The cockpit group was lowered by 14 mm; a 14 mm lower
   firewall extension closes the gap to the engine shelf. The roll hoop moved
   down with it, and new rear stays reconnect the hoop to the shelf.
5. **Engine, gearbox and pedals.** Added a low flat-12: sump, crankcase, two
   bank blocks, two red cam covers, plenum, twelve intake trumpets, pulley,
   two header bundles, plus a low gearbox and bellhousing. The driver's
   footwell now has clutch, brake and throttle pedals.
6. **Counts.** 11 NURBS surfaces (unchanged; body master hidden), **135
   Sculta solids** (up from 107), 0 SubD. The increased solid count is mostly
   the engine (13 parts), pedals (6), doors and liners (4), hinges (4), the
   open body shell, the lower firewall and the rebuilt roll brace.

## Wheel and chassis clearance

The chassis underside now has no skin across any wheel opening. The former
upper 2 mm of the undertray has been removed entirely; the wheel cutters now
extend beyond both faces of the 16–20 mm floor. The wheel wells therefore
show the full tire section and the wheel-house liners, not a bar across the
top of the rim.

Brake hardware was the second source of wheel intrusion:

- front brake discs now sit fully inboard of the alloy inner face, with a
  reduced thickness inside the alloy-to-upright gap;
- rear brake discs moved inboard and became 3.5 mm thick, clearing the alloy;
- calipers were slimmed in Y and moved inward so they no longer cross the
  wheel face or the upright;
- the short stub axles that reached through the wheel-hub volume were removed
  from the suspension unions.

The final exported GLB was scanned with the same four tire-envelope definitions
(outer/inner tire ring, rim cylinder and hub cylinder), sampling triangle
vertices, edge midpoints and centroids. **All 125 non-wheel parts pass with
zero sampled points inside any wheel envelope.** The wheel, tire, rim, brake
disc, caliper and hub parts themselves remain intentionally connected as the
rolling assembly.

The rear wheel-arch self-intersection is also fixed. The local smoothing was
small (a few control rows around the shoulders), but it removed the geometric
fold that prevented a solid shell and left the extreme-curvature slivers seen
in the previous finish.

![Asteria 60 low front view, wheels and floor clear](asteria60-chassis-front.png)

![Asteria 60 underside, floor wheel apertures now full thickness](asteria60-underside.png)

## NURBS master and the derived cut shell

The NURBS master remains **one 43×15 cubic surface** with wheel-arch valleys
in its boundary. It is hidden in the live document because untrimmed
tensor-product NURBS cannot carry door or cockpit holes. The finished body is
a **Sculta shell baked from that master at 0.05 mm thickness** and then cut.
This is a deliberate hybrid workflow:

- the master stays exact and editable, with all 11 NURBS surfaces preserved;
- the baked shell is the object that takes booleans, hinge cuts and exports;
- edits to the master are not automatically propagated to the finished shell —
  they must be re-baked and re-cut.

The 0.05 mm thickness is a numerical compromise. At 1:8 this is a 0.4 mm
full-scale skin, thin enough for the cut edges to read as sheet metal but far
thinner than a production body. The refairing keeps the same cut-shell
workflow; the master remains hidden and the control nets are shown below.

![NURBS source control-net technical sheet](asteria60-control-net.png)

| Surface(s) | Role | Net | Degree | Area | Exactness facts |
| --- | --- | --- | --- | ---: | --- |
| `asteria_body_v2` | main body master (hidden) | 43 × 15 | 3 × 3 | 162,325.81 mm² | open, internal `C2*`, all weights 1; sampled K ∈ [-0.02713, 0.02702] mm⁻¹; minimum sampled radius 0.995 mm (0.980 mm on the denser 1001×501 scan) |
| `asteria_canopy` | transparent tinted canopy | 15 × 11 | 3 × 3 | 54,899.70 mm² | open, internal `C2*`; opacity 0.18 |
| `asteria_roof` | painted roof cap | 10 × 5 | 3 × 3 | 9,870.72 mm² | open, internal `C2*`; sits above the glass |
| `asteria_apillar_L/R` | front A-pillar frames | 11 × 3 each | 3 × 2 | 457.69 mm² each | open strips; lift 0.68 mm above the canopy |
| `asteria_cpillar_L/R` | rear C-pillar frames | 10 × 3 each | 3 × 2 | 342.40 mm² each | open strips; lift 0.68 mm above the canopy |
| `asteria_headliner` | cabin headliner | 10 × 5 | 3 × 3 | 8,892.28 mm² | open, internal `C2*`; about 3.8 mm below the roof cap |
| `asteria_stripe_hood` | cream nose stripe | 13 × 3 | 3 × 2 | 4,742.48 mm² | open overlay; rebuilt as an 0.85 mm normal offset of the final A5 hood |
| `asteria_stripe_roof` | cream roof stripe | 9 × 3 | 3 × 2 | 3,045.74 mm² | open overlay; 0.90 mm above the roof panel |
| `asteria_stripe_tail` | cream rear-deck stripe | 8 × 3 | 3 × 2 | 2,774.75 mm² | open overlay; rebuilt as an 0.85 mm normal offset of the final A5 rear deck |

All 11 surfaces are polynomial (weights 1.0), with total area **248,151.67 mm²**.
The hidden master is included in `asteria60.3dm` (exported from a copy with the
master made visible) alongside the cut body shell; the GLB omits hidden surfaces
and therefore contains the cut shell rather than the duplicate master.

## Cockpit, cockpit opening and doors

![Asteria 60 cockpit and engine cutaway](asteria60-interior.png)

The cabin now sits below the beltline. The former drop-in floor was lowered
14 mm; the lower firewall extension spans the resulting 74–88 mm gap; the seats,
dashboard, steering wheel, centre console, door cards, roll hoop, harness bar
and extinguisher moved down with it. The roll stays were rebuilt to the new
hoop height. The glazing, roof panel, pillars and headliner remain separate
overlays and are unchanged.

The canopy is still a single transparent tinted sheet. The roof panel remains
opaque green and carries the cream roof stripe; the headliner is tan. The
real structural change is underneath them: the visible body shell has a
**central cockpit opening**, and both door apertures are cut through the shell.
The upper perimeter of the opening is formed by the body shoulders rather than
by a dark tub laid on top of the deck.

The doors are now separate objects:

- `asteria/doors/negY` is the driver's door (steering wheel at y = −32 mm);
- `asteria/doors/posY` is the passenger door;
- both groups contain the outer door shell, a dark leather liner skin, the door
  seam tubes, chrome pull and two chrome hinge barrels;
- each group has its pivot on the front hinge axis, at x = 60 mm,
  y = ±112 mm, z = 54.5 mm.

To open the driver's door in the Studio, select `asteria/doors/negY` in the
Objects / Assembly panel and rotate it **+28° about Z** around its group
origin. The passenger group uses the opposite sign. The open-driver image above
uses that pose. The live document is saved with the doors closed.

The glazing and roof are removed only in the two technical cutaway images
(`asteria60-interior.png` and `asteria60-engine.png`). The live document,
`.3dm`, and `.glb` keep them.

The fixed inner door cards remain part of the cockpit tub, while the doors
carry their own leather liners. Door edges are cut square with no rubber seals,
window frames, latch hardware or constraints; hinge motion is a group
transform, not an animation rig.

## Engine, gearbox and pedals

![Asteria 60 low flat-12 and gearbox cutaway](asteria60-engine.png)

The rear bay now carries a compact **flat-12**, visible through the glazing and
in the roof-removed cutaway:

- aluminium sump and crankcase, two horizontally opposed bank blocks;
- two red cam covers;
- central plenum with twelve polished intake trumpets in two rows;
- front pulley and two three-into-one header bundles;
- low gearbox and bellhousing behind the engine, under the rear shelf.

The inline engine parts are grouped as `asteria/engine`. The gearbox sits below
the rear glass height and is intentionally deep in the bay; the header bundles
are not plumbed to the separate rear exhaust tips. The engine is a display
assembly, not a simulation of combustion, cooling or transmission.

The driver's footwell has a clutch, brake and throttle pedal with aluminium
arms and rubber pads, grouped as `asteria/pedals`. They sit in the new lower
footwell in front of the driver's seat and are partly hidden by the dash and
steering wheel in normal views.

## Chassis and underbody

The underbody retains the dense endurance-racer package from the previous
pass, but the wheel apertures and brake/suspension clearances are corrected:

- **Floor / aero:** 510 × 216 × 4 mm undertray with four full-depth wheel
  apertures, five longitudinal floor strakes, front splitter and rear diffuser
  with five fins.
- **Wheel houses:** four dark half-pipe liners; the tire openings are clear.
- **Suspension:** double wishbones, uprights, coilovers with red springs, and
  brake calipers at all four corners.
- **Rear driveline:** rear differential/transaxle housing and two halfshafts;
  front and rear subframes.
- **Details:** chrome grille slats, headlamp/taillamp rings, twin exhausts,
  butterfly mirrors, door pulls, engine, gearbox and pedals.

The floor, wheel houses and suspension are intentionally hidden in the normal
exterior views; the low chassis and underside images show the clearance result.
The underside view uses the removed studio floor so the now-full-depth wheel
apertures, strakes, splitter and diffuser can be inspected.

## Validation

Evidence labels: **Geometry** = document/mesh checks; **Render** = external
POV-Ray image; **Both** = visible result plus geometry checks.

| Check | Result |
| --- | --- |
| Studio inspect (**Geometry**) | rev 139: **11 NURBS surfaces, 135 Sculta solids, 0 SubD**; all 135 solids report `WT=ok NM=0`; `asteria_body_v2` hidden; group pivots for both doors at the front hinge axis |
| Wheel-envelope sample scan (**Geometry**) | structural-pass scan: 125 non-wheel parts against four tire rings, rim cylinders and hub cylinders: **0 sampled envelope hits**; in the final state (A5) the body-to-tire radial clearance is still **6.0–6.2 mm** |
| Body NURBS DDG (**Geometry**) | final A5: 15,520 vertices / 30,528 faces; one manifold open component; 510 boundary edges; **362 sliver triangles**, min angle **3.0°** (was 536 / 2.2° after the first shoulder fix; 893 before) |
| Surface-quality scan, shoulder pass (**Geometry**) | exact 501×201 NURBS scan: minimum principal radius **0.973 mm** at the front wheel-arch shoulder (was 0.394 mm); shape RMS shift 0.469 mm; 176 of 645 control points fair |
| Fender/top-surface scan (**Geometry**) | exact 1001×501 NURBS scan: minimum principal radius **0.980 mm** (host inspect **0.995 mm**); hood centerline U rise **9.82 → 4.81 mm**; fender crest **−5.93 / −5.70 mm**; global center drop **5.538 → 3.723 mm**; wheel-arch upper lip **≈−3 mm**; shape deviation vs crown-intent **RMS 1.90 mm / max 6.19 mm (501×201)**; **597/645** controls changed |
| Top-cap scan (**Geometry**) | 13 sampled hood/rear-deck sections: local z extrema **22 → 0**; shape RMS shift 0.956 mm / max 5.23 mm; 215 of 645 top-cap control points changed; stripes rebuilt as 0.85 mm nominal normal offsets (measured centerline clearance 0.55–1.36 mm) |
| NURBS craft analysis (**Geometry**) | 11 surfaces, 44 open boundaries; 36 boundary-pair relations, **0 within the 0.593 mm G0 tolerance**; closest boundary pair 4.961 mm; no seam closure is claimed for the intentional overlays |
| GLB (**Both**) | **145 nodes**, 138,764 triangles, 4.09 MB; 10 visible NURBS + 135 solids; canopy material `alphaMode: BLEND`; bounds 553 × 237.57 × 142.37 mm; hierarchy flattened because visible NURBS are included |
| 3DM (**Both**) | 2.00 MB; **11 exact NURBS including the hidden body master + 135 mesh solids** |
| POV-Ray 3.8 (**Render**) | current A5 hero plus 1400×900 before/after evidence from external POV-Ray; primary 1600 × 1000; settings in the next section |
| Wheel/chassis behavior | Floor aperture skin removed; brake discs and calipers moved clear of the rim; suspension stub intrusions removed; body-arch self-intersection removed |

The body master remains one open NURBS sheet. Its derived mesh still has some
wheel-arch slivers at the tight transition: the first shoulder pass reduced
them from 893 faces to 329; the final A5 mesh has **362** slivers with a
**3.0°** minimum angle, and the mesh is no longer connected to a failing
solid bake. The door openings, cockpit opening, lowered tub, engine, gearbox,
pedals and liners are separate editable Sculta geometry and do not change the
master's control net.

## Finish review

*Taste Read:* this is now a finished 1:8 endurance GT study rather than a
body-overlay cockpit. It reads as a period racer with a real open cabin,
separate doors, a low flat-12 and a clean flat floor; the hard requirement is
that a car editor can see and manipulate the new structure while the NURBS
master remains available. Direction: dark hero plus functional detail views.
Mode: polish. Knobs: `FORM_BOLDNESS 7`, `LIGHT_DRAMA 5` in the dark studio,
`SCENE_DENSITY 4`.

Hard-gate checks: wheels contact the ground plane and are no longer crossed by
floor skin or suspension stubs; both doors are separate watertight shells with
hinge pivots and can be opened; the cockpit opening is a real cut in the body
shell; the engine, gearbox and pedals are present; all 135 solids are
watertight; the NURBS body master is retained; both 3DM and GLB export; units
and scale are consistent.

Known non-production boundaries remain:

- the NURBS master is hidden and not live-linked to the visible shell; body
  edits require a re-bake and re-cut;
- the cut shell is only 0.05 mm thick, and the door edges have no seals, latch
  hardware or window frames;
- the fixed cockpit door cards stay with the tub, while the doors carry their
  own liners;
- the engine and gearbox are simplified display assemblies, not fully plumbed
  or engineered;
- the suspension is static; there is no travel, steering or constraint rig;
- the seats and dashboard remain simplified at close range, and glass
  reflections still reduce cockpit legibility in bright full-car views.

**Score: 18/20.** The pass resolves the two largest previous shortcomings —
doors that were only shut lines and a cockpit tub sitting on the body deck —
and adds the engine, gearbox and pedals the earlier review called out. It
also fixes the wheel/chassis interference the user reported and removes the
wheel-arch fold that blocked a solid body bake.

Four later surface-quality passes remove the shoulder, top-cap, crown-intent
and fender/top-surface defects (minimum shoulder radius 0.394 → 0.973 →
0.980 mm; global transverse center drop 9.79 → 5.54 → 3.72 mm; exposed
hood/tail 2.60/4.30 → 2.39/3.18 mm; hood centerline U rise 9.8 → 4.8 mm) and
leave body-mesh slivers at 362 (min angle 3.0°). The package score is
unchanged because the non-production boundaries listed above still apply.

## Renders

Except for the primary hero, which is from the final state (A5), the
package-render set below was produced during the structural pass by external
POV-Ray 3.8 renders made with
`research/povray-bridge/scripts/render-t3s.sh` from the `.glb` exported out of a
session state. The script emits the final `.pov` files and `.glb` sidecars in
`.qa/asteria60-v3/final/out/`; only the finished PNGs are committed here. They
predate the shoulder, top-cap, crown-intent and fender/top-surface passes; the
current-body evidence is the primary hero, the fender-pass figures above and
the current GLB/3DM exports.

| Image | State / pose | Camera | Studio | Tessellation |
| --- | --- | --- | --- | --- |
| `asteria60-hero-dark.png` | doors closed; current A5 body | 1600×1000, FOV 28°, az 35°, elev 15°, margin 1.08 | dark `#4A4035→#17130F`, floor `#3A322A`, rig 1.55 | 32,32,512 |
| `asteria60-doors-open.png` | driver door +28° | 1600×1000, FOV 28°, az 35°, elev 16°, margin 1.08 | light `#D0C8B8→#8E877A`, floor `#B3AA9A`, rig 1.4 | 32,32,512 |
| `asteria60-interior.png` | driver door open; canopy, roof, headliner and roof stripe hidden | 1400×900, FOV 26°, az 35°, elev 31°, margin 1.08 | light, rig 1.35 | 28,28,448 |
| `asteria60-engine.png` | doors closed; canopy, roof, headliner and roof stripe hidden | 1400×900, FOV 26°, az 215°, elev 29°, margin 1.08 | dark, rig 1.55 | 28,28,448 |
| `asteria60-rear-dark.png` | doors closed | 1400×900, FOV 28°, az 215°, elev 18°, margin 1.08 | dark, rig 1.55 | 28,28,448 |
| `asteria60-chassis-front.png` | doors closed | 1400×900, FOV 28°, az 35°, elev 6°, margin 1.08 | light, rig 1.55 | 28,28,448 |
| `asteria60-underside.png` | doors closed, no studio floor | 1400×900, FOV 30°, az 35°, elev −26°, margin 1.15 | dark `#2F3134→#080909`, rig 1.55, low fill light | 28,28,448 |

All images used `--quality final`; the anti-aliasing/recursion strings were
`+Q9 +A0.015 +AM2 +R5`. The cutaway images remove glazing and roof only for
the render; the live document and exports keep them. The driver's door is saved
closed in the live document.

## Files

- [asteria60-hero-dark.png](asteria60-hero-dark.png) — primary dark hero, closed doors, current A5 body
- [asteria60-doors-open.png](asteria60-doors-open.png) — driver's door open in the light studio
- [asteria60-interior.png](asteria60-interior.png) — roofless cutaway of the lowered cockpit and engine bay
- [asteria60-engine.png](asteria60-engine.png) — rear cutaway of the flat-12 and gearbox
- [asteria60-rear-dark.png](asteria60-rear-dark.png) — closed rear three-quarter
- [asteria60-chassis-front.png](asteria60-chassis-front.png) — low front view after wheel-clearance fixes
- [asteria60-underside.png](asteria60-underside.png) — underside with full-depth floor apertures
- [asteria60-control-net.png](asteria60-control-net.png) — regenerated NURBS control-net sheet
- [asteria60-surface-quality-before-after.png](asteria60-surface-quality-before-after.png) — wheel-arch shoulder reflection lines before/after refairing
- [asteria60-surface-quality-full-car-before-after.png](asteria60-surface-quality-full-car-before-after.png) — full-car preview before/after (same dark studio and package parts)
- [asteria60-surface-quality-before-body.png](asteria60-surface-quality-before-body.png) / [after](asteria60-surface-quality-after-body.png) — body-master-only reflection-line studies
- [asteria60-top-refair-before-after.png](asteria60-top-refair-before-after.png) — hood and rear-deck before/after (normal paint)
- [asteria60-top-refair-reflection-before-after.png](asteria60-top-refair-reflection-before-after.png) — hood/rear-deck reflection-line comparison
- [asteria60-top-refair-sections.png](asteria60-top-refair-sections.png) — transverse sections and centerline before/after
- [asteria60-crown-pass-before-after.png](asteria60-crown-pass-before-after.png) — crown-intent pass: front, rear and top views before/after
- [asteria60-crown-sections.png](asteria60-crown-sections.png) — crown-intent pass: transverse sections and center-drop profile
- [asteria60-fender-pass-before-after.png](asteria60-fender-pass-before-after.png) — fender/top-surface pass: front, rear, side and top views before/after
- [asteria60-fender-sections.png](asteria60-fender-sections.png) — fender/top-surface pass: V sections, C/F longitudinal profiles and centerline rise
- [Surface-quality method and current-body measurements](../../SURFACE_QUALITY.md) — industry methods, tool mapping and case study
- [asteria60.3dm](asteria60.3dm) — 11 exact NURBS (including the body master) + 135 mesh solids
- [asteria60.glb](asteria60.glb) — 10 visible NURBS + 135 solids; canopy alpha-blended

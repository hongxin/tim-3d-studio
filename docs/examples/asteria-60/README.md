# Asteria 60 — NURBS endurance GT with a full cockpit and chassis

*A 1:8 1960s endurance GT concept built in Tim 3D Studio. The outer body is
one continuous editable NURBS sheet; the greenhouse now carries transparent
tinted glass, A- and C-pillar frames, a headliner, and a modeled two-seat
cockpit. Underneath the body is a flat underbody, a front splitter, a rear
diffuser, double-wishbone suspension, coilovers and rear drive axles.*

> **中文摘要：** Asteria 60 现在的完成版保留了原来的绿色/奶油赛车主题，并补上透明烟色座舱玻璃、A 柱与 C 柱、内顶、两张桶形座椅、仪表台、木圈方向盘、防滚架、灭火器、门缝线与门把手，以及全平底护板、前分流板、后扩散器和双叉臂悬架。当前文档包含 **11 个精确 NURBS 曲面、107 个全部水密的 Sculta 实体、0 个 SubD**；它仍是外观设计研究，而不是可注册上路的量产车。

![Asteria 60, warm dark studio hero](asteria60-hero-dark.png)

![Asteria 60, rear three-quarter](asteria60-rear-dark.png)

## At a glance

| | |
| --- | --- |
| Scale | 1:8 design study |
| Body | about **530 × 230 mm** (single NURBS shell); wheelbase **325 mm**; tires **Ø 86 mm** |
| Overall with aero and mirrors | **553 × 237.6 × 142.4 mm** |
| NURBS | **11 exact surfaces** — body, canopy, roof, A-pillars, C-pillars, headliner, three stripes |
| Supporting solids | **107** watertight Sculta parts; all `WT=ok NM=0` |
| Subdivision surfaces | none |
| Glass | transparent tinted canopy `#2A3A42`, opacity 0.18; roof panel and cream stripe stay opaque |
| Cockpit | two bucket seats, harnesses, dashboard, three gauges, wood-rim steering wheel, centre console, gear lever, roll hoop + rear braces, extinguisher, door cards, headliner, rear engine shelf |
| Chassis / aero | flat floor pan with wheel apertures, floor strakes, front splitter, rear diffuser with five fins, subframes, wishbones, coilovers, calipers, rear axles |
| Finish | external POV-Ray 3.8 renders; primary hero 1600 × 1000, supporting views 1400 × 900 |
| Exports | `.3dm` exact NURBS + solid meshes; `.glb` tessellated scene with alpha-blended glazing |

## What changed in this pass

The first pass was an exterior-only design study: 6 NURBS surfaces, 32 Sculta
supports, an opaque canopy, and no underbody. This pass keeps that body and
turns the model into a complete show car:

1. **Glasshouse.** The NURBS canopy changed from opaque black to transparent
   tinted glass. Four new NURBS strips (two A-pillars, two C-pillars) frame the
   glass; the roof panel, three stripes and a new interior headliner remain
   separate NURBS overlays. The glazing is now alpha-blended in both GLB and
   the POV export.
2. **Cockpit.** Added a dark cockpit tub with floor, door cards, firewall and
   rear engine shelf; two saddle-leather bucket seats with cream inserts;
   harnesses; a dashboard with three round gauges; a wood-rim steering wheel;
   centre console, gear lever and glovebox; a roll hoop with rear braces and
   harness bar; a fire extinguisher; door pulls; and a headliner.
3. **Doors and mirrors.** Four door shut lines per side were sampled from the
   actual exterior body surface and fitted as fine dark Sculta tubes. Chrome
   door pulls and two bullet mirrors give the body a clear door/greenhouse
   read.
4. **Chassis and underbody.** Added a 510 × 216 × 4 mm floor plate with four
   wheel apertures; five longitudinal floor strakes; a front splitter and a
   rear diffuser with fins; four half-pipe wheel-house liners; front and rear
   subframes; four double-wishbone corners with coilovers; brake calipers; and
   rear drive axles/transaxle.
5. **Counts.** **11 NURBS surfaces** (up from 6) and **107 Sculta solids** (up
   from 32); 0 SubD. The outer body, wheel arches and livery are unchanged.

## NURBS source

The concrete NURBS achievement remains the **single 43×15 body surface**. The
wheel arches are part of the outer boundary of that one sheet; they are not
Boolean cuts. The glasshouse and cabin elements are intentionally separate
overlays because the kernel is an untrimmed tensor-product B-spline kernel.

| Surface(s) | Role | Net | Degree | Area | Exactness facts |
| --- | --- | --- | --- | ---: | --- |
| `asteria_body_v2` | main outer body | 43 × 15 | 3 × 3 | 164,944.71 mm² | open, internal `C2*`, no degenerate spans; K ∈ [-1.287, 1.894] mm⁻¹ |
| `asteria_canopy` | transparent tinted canopy | 15 × 11 | 3 × 3 | 54,899.70 mm² | open, internal `C2*`; opacity 0.18; single glass sheet |
| `asteria_roof` | painted roof cap | 10 × 5 | 3 × 3 | 9,870.72 mm² | open, internal `C2*`; sits above the glass |
| `asteria_apillar_L/R` | front A-pillar frames | 11 × 3 each | 3 × 2 | 457.69 mm² each | open strips; lift 0.68 mm above the canopy |
| `asteria_cpillar_L/R` | rear C-pillar frames | 10 × 3 each | 3 × 2 | 342.40 mm² each | open strips; lift 0.68 mm above the canopy |
| `asteria_headliner` | cabin headliner | 10 × 5 | 3 × 3 | 8,892.28 mm² | open, internal `C2*`; about 3.8 mm below the roof cap |
| `asteria_stripe_hood` | cream nose stripe | 13 × 3 | 3 × 2 | 4,718.48 mm² | open overlay; 0.85 mm above the hood |
| `asteria_stripe_roof` | cream roof stripe | 9 × 3 | 3 × 2 | 3,045.74 mm² | open overlay; 0.90 mm above the roof panel |
| `asteria_stripe_tail` | cream rear-deck stripe | 8 × 3 | 3 × 2 | 2,746.35 mm² | open overlay; 0.85 mm above the rear deck |

All 11 surfaces use polynomial weights (all 1.0). Total NURBS area is about
250,718 mm². Every surface keeps its internal spline continuity: `C2*` for
the body, canopy, roof and headliner; `C2*/C2` for the stripes and pillar
strips. The NURBS source remains live and editable; `.3dm` keeps exact
`NurbsSurface` data.

![NURBS control-net technical sheet](asteria60-control-net.png)

The technical sheet is generated from the actual control grids, not from a
render mesh. The body, greenhouse overlays and cabin overlays are drawn at
different source resolutions so the control-net structure remains readable.

## Glasshouse, cockpit and doors

![Asteria 60 cockpit through transparent glazing](asteria60-interior.png)

The glasshouse is a **single transparent NURBS sheet** with four body-colored
NURBS pillars. The roof panel remains opaque green, the cream stripe runs
across it, and a tan headliner sits inside. The car is a two-seater:

- two saddle-leather bucket seats with cream inserts and shoulder harnesses;
- dark dashboard, three round cream-faced gauges, wood-rim steering wheel and
  steering column;
- centre console with gear lever and armrest, glovebox, inner door pulls;
- dark roll hoop, rear braces and harness bar;
- fire extinguisher on the passenger side;
- dark cockpit floor and door cards, rear firewall, and a ribbed engine shelf
  behind the seats.

The glazing opacity is deliberately low (0.18) so the cabin reads through the
glass while the pillars, headliner and reflections keep it visibly a window.
The canopy is a single sheet, not separate openable panes. The four door shut
lines are thin black Sculta tubes sampled from the NURBS-derived body mesh;
they read as panel gaps but are not cut openings or hinges. Chrome door pulls
and bullet mirrors on stalks complete the exterior door/greenhouse read.

![Asteria 60 light studio view](asteria60-hero-light.png)

## Chassis and underbody

![Asteria 60 low front three-quarter with splitter and floor](asteria60-chassis-front.png)

![Asteria 60 low rear three-quarter with diffuser and underbody](asteria60-chassis-rear.png)

![Asteria 60 underside with the studio floor removed](asteria60-underside.png)

The underside view is rendered with the studio floor removed so the flat
undertray, four wheel apertures, floor strakes, splitter and diffuser are
visible. The mechanical suspension sits above the floor and is not exposed in
this view; it remains part of the document and exports.

The underbody is built like a flat-floor endurance racer:

- **Floor / aero:** a 510 × 216 × 4 mm undertray with four wheel apertures,
  five longitudinal floor strakes, a front splitter and a rear diffuser with
  five vertical fins.
- **Wheel houses:** four half-pipe dark wheel-house liners fitted around the
  tires; they close the wheel openings and make the flat floor read as a real
  underbody rather than an open shell.
- **Suspension:** double-wishbone arms and uprights at all four corners,
  coilovers with red coil springs, and brake calipers on all four brake discs.
- **Rear driveline:** a rear differential/transaxle housing and two halfshafts
  running to the rear hubs. A front and rear subframe tie the suspension
  pickups together.
- **Door / mirror hardware:** four door shut lines, two chrome door pulls and
  six Sculta mirror parts (stalk, housing, glass per side).

The flat floor and wheels hide most mechanical detail in normal exterior views
while the splitter, diffuser, floor edge and wheel houses are visible from the
low views. The suspension, axles and subframes remain present and inspectable
in the Studio document and outside exports.

## Validation

Evidence labels: **Geometry** = document/mesh checks; **Render** = external
POV-Ray image; **Both** = visible result plus geometry checks.

| Check | Result |
| --- | --- |
| Studio inspect (**Geometry**) | 11 NURBS surfaces, 107 Sculta solids, 0 SubD; all 107 solids report `WT=ok NM=0` |
| NURBS craft analysis (**Geometry**) | 11 surfaces, 44 open boundaries, all weights polynomial; no boundary pair within the 0.30 mm G0 tolerance. A-pillars, C-pillars and headliner are intentional overlays; the closest canopy–A-pillar boundary gap reported by DDG is 0.63 mm. No inter-patch G1/G2 seam is claimed. |
| DDG NURBS topology (**Geometry**) | all 11 tessellations are single-component, manifold, 0 non-manifold edges/vertices, 0 degenerate faces. Body contains 893 sliver triangles at the tight wheel-arch transition; canopy 2 slivers. |
| GLB / 3DM (**Both**) | GLB has 118 nodes (11 NURBS + 107 solids); canopy material is `alphaMode: BLEND`; overall bounds 553 × 237.6 × 142.4 mm. 3DM contains exact NURBS plus solid meshes. |
| POV-Ray 3.8 (**Render**) | primary hero rendered at 1600 × 1000 with NURBS tessellation `32,32,512`; supporting views at 1400 × 900 with `28,28,448`; `+Q9 +A0.015/+A0.02 +AM2 +R5`. |

The body remains one open NURBS sheet by design; its derived mesh has the same
wheel-arch sliver concentration as in the exterior-only version. The added
pillars, headliner, glass, interior and chassis are separate editable NURBS or
Sculta entities and do not change the body's control net.

## Finish review

*Taste Read:* for car-design readers and the Tim 3D Studio community, this is
a 1:8 NURBS endurance GT show car, with a period-racer mood, a complete
glasshouse/cockpit and an underbody; the hard requirement is that the car
reads as a finished vehicle from multiple angles while the body stays a live
NURBS source. Direction: hero single-object portrait plus technical
cockpit/chassis views. Mode: polish. Knobs: `FORM_BOLDNESS 7`,
`LIGHT_DRAMA 5` (6 in the dark hero), `SCENE_DENSITY 3`.

Hard-gate checks: wheels contact the ground plane; the chassis floor, wheel
houses, doors and greenhouse are present in depth; all 107 support solids are
watertight; the canopy is alpha-blended and reads as glass; both 3DM and GLB
export; units and scale are consistent. Known non-production boundaries
  remain: the doors are shut lines only, the cockpit is a dark tub layered over
  the body deck rather than a trimmed opening, the seats/dash are simplified,
  and there are no engine internals, pedal box or functional suspension travel.

**Score: 17/20.** The score is held back by three visible items: the seat and
dashboard forms remain blocky at close range; the glass reflections still
reduce cockpit legibility in bright studio views; and the flat floor hides
most suspension detail from ordinary exterior angles. The pass fixed the
largest previous weaknesses — an opaque, empty-looking greenhouse, an
exterior-only body, and a car with no underbody — by adding transparent
framed glazing, a complete cockpit, door/greenhouse cues, mirrors and a full
underbody/aero/suspension set.

## Renders

All final images are external POV-Ray 3.8 renders of the `.pov` scene exported
from the live Studio document. POV-Ray is not invoked by Tim 3D.

- Dark hero: `--width 1600 --height 1000 --fov 28 --azimuth 35 --elevation 15
  --quality final --margin 1.08 --background "#4A4035,#17130F"
  --floor-color "#3A322A" --floor-reflection 0.22 --floor-roughness 0.28
  --rig-scale 1.55 --tessellation 32,32,512`
- Light hero: same camera and tessellation `28,28,448`, with
  `--background "#D0C8B8,#8E877A"`, `--floor-color "#B3AA9A"`,
  `--floor-reflection 0.18`, `--floor-roughness 0.35`.
- Rear, interior and chassis views: 1400 × 900, light or dark studio as shown,
  with the same light-rig structure. Interior uses elevation 31° and FOV 26°;
  chassis views use elevation 6° (front) and 7° (rear).
- Underside technical view: 1400 × 900, FOV 30°, elevation -26°, floor removed
  with `--no-floor`, dark studio, with a low fill light.

POV-Ray final options were `+Q9 +A0.015` (primary hero) or `+A0.02`
(supporting views), with `+AM2 +R5`.

## Files

- [asteria60-hero-dark.png](asteria60-hero-dark.png) — primary warm-dark hero
- [asteria60-hero-light.png](asteria60-hero-light.png) — light-studio exterior
- [asteria60-rear-dark.png](asteria60-rear-dark.png) — rear three-quarter view
- [asteria60-interior.png](asteria60-interior.png) — cockpit through the glazing
- [asteria60-chassis-front.png](asteria60-chassis-front.png) — low front view
  showing splitter, floor edge and wheel houses
- [asteria60-chassis-rear.png](asteria60-chassis-rear.png) — low rear view
  showing diffuser, rear underbody and cabin
- [asteria60-underside.png](asteria60-underside.png) — floorless underside view
  of the flat undertray and aero
- [asteria60-control-net.png](asteria60-control-net.png) — NURBS control-net
  technical sheet
- [asteria60.3dm](asteria60.3dm) — exact NURBS surfaces plus solid meshes and
  names, for Rhino/OpenNURBS
- [asteria60.glb](asteria60.glb) — tessellated viewing/export scene, with
  canopy glass alpha mode `BLEND`

The POV-Ray `.pov` scenes are intentionally not committed. The final render
settings above regenerate them from the finished document. See
[Finishing with POV-Ray](../../POVRAY.md) for the handoff model.

## Boundaries

- This remains an **exterior/cockpit design study**: there is no functional
  door mechanism, no trimmed cockpit opening, no engine internals, pedal box,
  wiring, glass-open mechanism or suspension travel validation.
- The glasshouse is a transparent NURBS canopy with separate NURBS A- and
  C-pillar and headliner overlays; it is not a set of separate openable windows.
  Door shut lines are dark raised Sculta tubes sampled from the body surface;
  door pulls and mirrors are static.
- The cockpit is a drop-in dark tub that covers the body deck; the body is
  still the same untrimmed 43×15 NURBS sheet. Interior seats and dashboard are
  simplified and not production-shaped.
- The chassis is visually complete as a design study, not engineered: parts
  overlap for assembly, there is no kinematic motion check, and the flat floor
  and wheels hide the suspension in normal exterior views.
- NURBS surfaces remain open untrimmed sheets by design. The body's derived
  mesh still has 893 sliver triangles around the wheel arches; high-resolution
  tessellation is used for the final renders. The 107 Sculta parts are
  watertight derived solids, but this is not a single watertight car-shell
  mold or a production mesh.
- No real-brand replica, logo, third-party model or texture asset is used.

## License

The example, its exports and its renders are part of Tim 3D Studio and are
distributed under **GPL-3.0-or-later**.

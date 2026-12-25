# Asteria 60 — a NURBS-first endurance GT concept

*A 1:8 exterior design study built in Tim 3D Studio. The body is one continuous,
editable cubic B-spline surface; the bubble canopy, roof panel and cream stripe
are separate NURBS overlays; 32 supporting Sculta solids carry the wheels, lamps,
grille, exhausts and trim.*

> **中文摘要：** Asteria 60 是一台原创的 1960 年代耐力 GT 概念车，以 1:8 比例建模。车身主体是一个连续的 43×15 三次 B 样条曲面；气泡座舱、车顶和三条奶油色条纹是独立 NURBS 覆盖层；轮组、灯组、格栅、排气和端板由 32 个水密 Sculta 实体构成。所有 NURBS 保持可编辑，没有 bake 成网格来替代车身。

![Asteria 60, warm dark studio hero](asteria60-hero-dark.png)

![Asteria 60, light studio framing](asteria60-hero-light.png)

![Asteria 60, rear three-quarter](asteria60-rear-dark.png)

## At a glance

| | |
| --- | --- |
| Scale | 1:8 design study; body about **530 × 230 mm**, overall about **539 × 232 × 142 mm** with exhausts, bumpers and roof stripe |
| Wheelbase | **325 mm**; tires **Ø 86 mm** |
| NURBS | **6 exact surfaces** — body, canopy, roof and three stripe overlays |
| Supporting solids | **32** watertight Sculta parts; all `WT=ok NM=0` |
| Subdivision surfaces | none |
| NURBS continuity | internal `C2* / C2*` for body, canopy and roof; stripes `C2* / C2` |
| NURBS weights | **all 1.0** (exact polynomial B-spline specialization of NURBS) |
| Finish shown | external POV-Ray 3.8 render of the plugin's exported `.pov` scene, 1600 × 1000 |
| NURBS export tessellation | `32,32,512` |

The concept is an original marque design: it does not reproduce a real car,
logo or production body. The dark glazing is an opaque design-study surface,
not a simulated interior.

## The NURBS source

The primary NURBS statement is the **single 43×15 body surface**
(`asteria_body_v2`): wedge nose, long hood, four wheel-arch valleys, rear
haunches and Kamm tail are one continuous `deg 3×3` B-spline sheet. The wheel
arches are **not** Boolean cuts; they are part of the outer boundary of the
same surface. This is why the body remains fully editable with ordinary
control-point edits instead of a trimmed solid.

| Surface | Role | Net | Degree | Area | Exactness facts |
| --- | --- | --- | --- | ---: | --- |
| `asteria_body_v2` | main outer body | 43 × 15 | 3 × 3 | 164,944.71 mm² | open, internal `C2*`, no degenerate spans; K ∈ [-1.287, 1.894] mm⁻¹ |
| `asteria_canopy` | dark bubble canopy | 15 × 11 | 3 × 3 | 54,899.70 mm² | open, internal `C2*`; base is embedded in the body crown |
| `asteria_roof` | painted roof panel | 10 × 5 | 3 × 3 | 9,870.72 mm² | open, internal `C2*`; sits above the canopy crown |
| `asteria_stripe_hood` | cream nose stripe | 13 × 3 | 3 × 2 | 4,718.48 mm² | open overlay; 0.85 mm above the body hood |
| `asteria_stripe_roof` | cream roof stripe | 9 × 3 | 3 × 2 | 3,045.74 mm² | open overlay; 0.90 mm above the roof panel |
| `asteria_stripe_tail` | cream rear-deck stripe | 8 × 3 | 3 × 2 | 2,746.35 mm² | open overlay; 0.85 mm above the body deck |

All six surfaces are exact NURBS/B-spline objects in the document. Export
converts them to display triangles only at render/export time; `.3dm` keeps the
exact `NurbsSurface` objects.

The 32 supporting Sculta solids are:

- four tires, four five-hole wheel faces, four hubs and four brake backing discs;
- two headlamp housings and lenses, two taillamp housings and lenses, and one
  set of four chrome lamp rings;
- nose and tail bulkheads, chrome front/rear bars, five vertical grille slats,
  and two hollow exhaust tips.

## Why the form is built this way

Tim 3D's NURBS kernel works with untrimmed tensor-product patches. The car
therefore uses the body's own boundary for the four wheel arcs and uses
layered NURBS sheets for the canopy, roof and livery rather than trimming a
single skin. That choice is visible in the final model: the canopy edge sits
into the green body and the roof panel sits over it, with a continuous
cream stripe split across hood, roof and rear deck.

Two building steps mattered for surface quality:

1. **Symmetric cross-sections.** The final body uses 15 points per
   cross-section (seven left-side points, centreline, seven mirrored points),
   including both lower body edges. An earlier 14-point mirror omitted the
   lower right edge, which produced an asymmetric wheel arch and a visible
   surface problem.
2. **Hood centre above the wheel-arch crown.** With the original low hood,
   the ball of the front fender sat above the hood centreline; the tensor
   patch folded at the arch transition and produced a small self-overlapping
   eye on the fender. Raising the centreline above both arch crowns and adding
   stations around both wheel openings removed the fold. The final body has 43
   U stations, with extra rows around the front and rear arches.

The surface report (`tim3d_nurbs analyze`, 0.30 mm G0 tolerance, 2° G1
threshold) found **24 open boundaries and 0 boundary pairs within tolerance**;
the closest reported pair is 19.11 mm apart. That is expected, not a failed
join: the canopy, roof panel and three stripes are intentional overlays, not
stitched panels. There is no claim of a multi-patch G1/G2 body seam far from
the real geometric experiment.

The NURBS control nets are visualised in
[asteria60-control-net.png](asteria60-control-net.png), generated from the
actual 43×15, 15×11 and 10×5 grids.

![NURBS control-net technical sheet](asteria60-control-net.png)

## Validation

| Check | Result |
| --- | --- |
| Studio inspect | 6 NURBS surfaces, 32 Sculta solids, no SubD; each solid reports `WT=ok NM=0` |
| NURBS inspect | non-degenerate spans for all surfaces; body `K ∈ [-1.28714, 1.89437]`, `H ∈ [-32.219, 72.734]`; canopy `K ∈ [-0.01986, 0.00262]` |
| NURBS analyze | 6 surfaces, 24 open boundary loops, 16 nearest seam relations, none within 0.30 mm; every surface reports polynomial weights; all internal continuity values as in the table |
| DDG NURBS topology | all 6 tessellations: one component, genus 0, manifold, 0 non-manifold edges/vertices, 0 degenerate faces |
| DDG body caveat | the body's derived tessellation reports **893 sliver triangles** (minimum angle 0.3°) around the tight wheel-arch transition; 0 degenerate faces |
| POV-Ray | external POV-Ray 3.8 rendered both final scenes; the hero and rear were rendered at 1600×1000 with NURBS tessellation `32,32,512` |

The open NURBS sheets are deliberate. This is a design-study surface model, not
a watertight NURBS solid and not a solid-only WishCheck delivery. No bake or
Boolean trim was used on the body.

## Renders

The final images are external POV-Ray 3.8 renders of the `.pov` scene exported
from the live Studio document. POV-Ray is not invoked by Tim 3D.

Dark-studio hero and rear:

```text
--width 1600 --height 1000 --fov 28 --quality final --margin 1.08
--azimuth 35 --elevation 15                     # hero
--azimuth 215 --elevation 18                    # rear
--background "#4A4035,#17130F" --floor-color "#3A322A"
--floor-reflection 0.22 --floor-roughness 0.28 --rig-scale 1.55
--tessellation 32,32,512

povray +Iscene.pov +Oimage.png +W1600 +H1000 +FN +Q9 +A0.015 +AM2 +R5
```

Light-studio hero uses the same camera, FOV and tessellation with
`--background "#D0C8B8,#8E877A"`, `--floor-color "#B3AA9A"`,
`--floor-reflection 0.18`, `--floor-roughness 0.35`.

## Files

- [asteria60-hero-dark.png](asteria60-hero-dark.png) — final warm-dark hero,
  1600 × 1000
- [asteria60-hero-light.png](asteria60-hero-light.png) — light-studio version
- [asteria60-rear-dark.png](asteria60-rear-dark.png) — rear three-quarter view
- [asteria60-control-net.png](asteria60-control-net.png) — control-net
  technical sheet
- [asteria60.3dm](asteria60.3dm) — exact NURBS surfaces plus solid meshes and
  names, for Rhino/OpenNURBS
- [asteria60.glb](asteria60.glb) — tessellated viewing/export scene

The POV-Ray `.pov` files are intentionally not committed: the hero scene is
multi-megabyte and is reproducible from the live document with the command
above. See [Finishing with POV-Ray](../../POVRAY.md) for the handoff model.

## Boundaries

- Exterior design study only: no cabin interior, opening doors, engine,
  suspension kinematics or production tolerances.
- The canopy is a dark opaque glazing surface; it is not transparent glass over
  a modeled interior.
- No trim curves, NURBS booleans or inter-panel G1/G2 stitching were used. The
  body, canopy, roof and stripes remain separate open surfaces.
- The derived display mesh still carries sliver triangles where the wheel-arch
  boundary is sampled most tightly. The high-tessellation POV export is used
  for the final images; this is not a production mesh.
- No real-brand replica, logo or third-party model asset was used.

## License

The example, its exports and its renders are part of Tim 3D Studio and are
distributed under **GPL-3.0-or-later**.

# Offline finish with POV-Ray

Tim 3D Studio's PNG renderer is an **interaction preview**: it is fast, runs on
the Sculta studio renderer and is meant for checking form, framing and material
intent while modeling. A final ray-traced still is a separate evidence stage.

The plugin exports a render-ready **POV-Ray 3.8 scene** (`.pov`) from the same
geometry as its GLB export. The scene uses POV-Ray's area lights, soft shadows,
recursive reflection/refraction, Fresnel and radiosity. POV-Ray itself is not
bundled and the plugin does not invoke it.

## Export

From the CLI:

```bash
tim3d export cli-vessel --format pov --out vessel.pov --tessellation 16,16,512
```

From the Studio export menu, the `.pov` entry writes a **default** studio scene.
For interiors, explicit lights or a different framing, use the CLI or the
`tim3d_studio` tool:

```json
{
  "action": "export",
  "format": "pov",
  "path": "room.pov",
  "tessellation": { "uPerSpan": 16, "vPerSpan": 16, "maxSamples": 512 },
  "pov": {
    "floor": false,
    "width": 1600,
    "height": 1067,
    "azimuth": 28,
    "elevation": 18,
    "margin": 1.02,
    "rigScale": 1.6,
    "extraLights": [
      { "x": -1.1, "y": 1.4, "z": 1.7, "r": 1.0, "g": 0.82, "b": 0.62 }
    ]
  }
}
```

The export is derived from the current unified GLB:

- visible NURBS become tessellated meshes;
- visible SubD uses its derived display/limit mesh;
- solid-only scenes keep the native Sculta groups and instance nodes;
- mixed scenes use the unified GLB and warn when group/instance hierarchy was
  flattened.

The `.pov` file is not a second source of truth and is not a rendered image.
Re-export after a geometry or material change. Use the embedded reference
topic `finish` for agent-facing instructions.

## Options

CLI flags mirror the bridge options. Tool users pass the camelCase object
shown above.

| Option | Default | Meaning |
| --- | --- | --- |
| `width`, `height` | 1600, 1000 | Camera aspect and vertex-fit framing. **Not encoded in the SDL**; pass matching `+W`/`+H` to POV-Ray. |
| `fov` | 32 | Horizontal camera field of view in degrees. |
| `azimuth`, `elevation` | 38, 22 | Auto-camera angles in degrees. |
| `margin` | 1.08 | Framing margin factor; values below 1 crop. |
| `quality` | `preview` | Radiosity/light sampling preset; not a render resolution. |
| `radiosity` | true | Emit the global-illumination block. |
| `floor` | true | Studio ground plane. Set false for room/building interiors. |
| `floorColor` | dark polish | sRGB `#RRGGBB` floor color. |
| `floorReflection` | 1.0 | Fresnel reflection ceiling, 0..1. |
| `floorRoughness` | 0.025 | Floor highlight roughness. |
| `background` | dark studio gradient | `#RRGGBB` or `#RRGGBB,#RRGGBB` (top, bottom), sRGB. |
| `rigScale` | 1.0 | Scales the three studio area lights. Walls can occlude the rim light; try 1.2–2.0 for interiors. |
| `glassIor` | 1.5 | Refraction index for transparent **closed** meshes. |
| `extraLights` | none | Repeatable POV point lights. Coordinates are POV metres and linear RGB, not document units or sRGB. |
| `inspection` | `off` | Mirror finish study: `off`, `zebra` (broad reflected bands) or `reflection-lines` (narrow reflected lines). Selected opaque materials become mirrors; transparent glass keeps its glass finish. |
| `inspectionMaterials` | all opaque | Material names to convert to mirrors in inspection mode. Empty means every opaque material. |
| `inspectionCount` | 16 | Reflected band count, 2..96. |
| `inspectionAxis` | `x` | Stripe normal axis, `x`, `y` or `z`. Rotate the stripe axis to expose different curvature directions. |
| `tessellation` | 8,8,160 | Per-export NURBS samples `(uPerSpan, vPerSpan, maxSamples)`; GLB/POV exports only. `16,16,512` is a useful final setting. |

Per-export tessellation builds a transient snapshot; it does not replace the
interactive Studio snapshot or the service default. SubD detail is controlled
by its document display level and solids are unaffected.

## Surface-inspection studies

`inspection="reflection-lines"` (or `zebra`) turns the selected opaque
materials into mirrors and adds a camera-invisible emissive sphere carrying
parallel light bands. This is an automotive-style reflection study, not a
texture that is saved into the model.

```bash
tim3d export car --format pov --out car-body-lines.pov \
  --inspection reflection-lines --inspection-material tim3d_baked_asteria_body_shell \
  --inspection-axis x --inspection-count 12 --no-floor --background "#050505"
```

Use a dark background, `floor=false`, one target material and two stripe axes
(`x` vs `y`/`z`) to avoid mistaking a lighting direction for a surface defect.
Keep camera, tessellation, stripe count and stripe axis identical when
comparing before/after states. The render is derived from the tessellated GLB,
so it does not replace exact NURBS continuity, curvature-radius and seam
checks in `tim3d_nurbs(action="analyze"|"inspect")`.

## Render

Use a POV-Ray **3.8** build, run from the scene directory, and pass the same
dimensions:

```bash
povray +Iscene.pov +Ofinal.png +W1600 +H1000 +FN +Q9 +A0.015 +AM2 +R5
```

`+Q9` enables reflection, refraction and radiosity. While iterating, use a
coarser antialiasing threshold; render the final at the target resolution. Keep
the `.pov`, POV log, PNG and any review sheet with the export. A reproducible
record is more useful than a lone hero image.

For a product-style still, the default studio camera and floor are usually the
right starting point. For a room, set `floor=false`, supply practical lights
with `extraLights`, and use the finish reference's evidence loop. The auto
camera still looks at the bounding-box center and has no explicit look-at
position yet; an opaque room with the camera outside its walls is a known
limitation of this first export slice.

## Evidence

After rendering, record the external finish with WishCheck:

```bash
tim3d check <session> --category general \
  --finish-stage external --finish-note "POV-Ray 3.8 ray-traced finish" \
  --render final.png --multiview turnaround.png --export scene.glb
```

The plugin's GLB remains the model asset. A POV-Ray image is a finish artifact,
not mesh content. Do not report an internal Studio PNG as a ray-traced render or
claim an external POV render as part of the GLB.

## Scope and limits

- NURBS are approximated by the exported mesh; higher tessellation improves
  silhouettes and shading, not exact NURBS intersection.
- glTF metallic-roughness factors are mapped to classic POV-Ray finishes. PBR
  textures/UVs, clearcoat, sheen, anisotropy and other material-scale details
  are not exported.
- The current GLB does not carry a light rig, camera state or emissive practical
  lights. Use `extraLights` and studio options, or a task-specific bridge.
- Glass refraction requires a closed, consistent mesh. Open sheets only get
  alpha transparency.
- The export is render-ready, not a render. There is no automatic POV-Ray
  invocation in this slice.
- POV-Ray is AGPL-3.0-or-later. This plugin invokes it as an external process
  and does not ship POV-Ray source or binaries.

For the underlying investigation see the repository's research notes in
`research/povray-bridge/` when present.

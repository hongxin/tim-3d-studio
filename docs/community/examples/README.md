# Practice example renders

These are actual field results from the modeling practice summarized in
[the retrospective](../../RETROSPECTIVE.md). They are finish images, not assets
inside the GLB.

- [`study-pov.png`](study-pov.png) — the "My Study" scene: 1 NURBS sheet, 1 SubD
  cushion and 71 Sculta solids (73 parts, 33 materials), rendered with POV-Ray
  3.8. This is the research-phase GLB → POV-Ray finish path that v0.4.0
  productized as the `pov` export; the image was rendered before the native
  export existed. The production export was later verified end to end on the
  Tidal Vessel study with POV-Ray 3.8.
- [`american-bedroom-v2.png`](american-bedroom-v2.png) — the American bedroom:
  235 watertight Sculta solids in 34 groups, finished in Blender 4.5 LTS /
  Cycles from the exported model. It is an example of the "finish is a separate
  stage" boundary from the same retrospective.
- [`pencil-case-pov.png`](pencil-case-pov.png) — the 97-part pure-Sculta
  "first-grade pencil case" used as a taste-3d review/validation case, finished
  in POV-Ray 3.8 at 1600 × 1067. A stylized fan-made clone-trooper figure is
  included as an accessory; it is not affiliated with or endorsed by Lucasfilm
  or Disney.

The scene instances used for these practice images are not part of the plugin's
benchmark dataset. These images are part of Tim 3D Studio and are distributed
under GPL-3.0-or-later.

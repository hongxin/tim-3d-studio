# From Wish to finish: a practice retrospective

> 2026-12-25 · Tim 3D Studio field retrospective

Tim 3D Studio has accumulated a lot of capability: three geometry kernels, a
shared live document, wish contracts, evidence gates, assembly editing,
multi-view review sheets, a clean-room benchmark and, with this release, an
offline POV-Ray scene export. A feature list cannot explain which of those
capabilities matter when a model is actually being built, checked, rendered and
revised.

This is not a release announcement. It is an honest account of what a stretch
of real modeling made us change our minds about, what we got wrong, and the
small number of invariants we would protect in the next round.

## 1. The practice in numbers

The observations below come from field sessions, several of which are
deliberately not shipped as benchmark assets. The public, reproducible part of
the record is the fixed Wish dataset and its clean-room baseline.

| Setting | What was exercised | What we learned to measure |
| --- | --- | --- |
| 14-case Wish benchmark | Landmarks, plush, mechanical, vessel and general props; fixed prompts and a verified F/R/B/L turnaround per case | 13 pass, 1 pass-with-warnings, 0 fail, 14/14 automated pass in the recorded v2.1 clean-room baseline; manual sign-off is still visible as open work |
| American bedroom | 4.4 × 4.6 × 2.75 m interior; 235 Sculta solids in 34 groups; two daylight/dusk Cycles finishes at 1600 × 1067 | 235/235 watertight solids, but the geometry was not the whole result: the final image needed a separate finishing pass |
| Qiushi Lecture Hall | A large campus landmark; the final v4 has 566 Sculta parts, 26 materials and 837,060 triangles | 566 parts can be rebuilt, but a wrong reading of the building (v3) is not a detail-fix; user correction produced a new structure, not a decoration pass |
| My Study | 1 NURBS sheet, 1 SubD cushion, 71 Sculta solids; 73 parts and 33 material slots; 12,512 triangles at default export, 15,584 at high tessellation | The same geometry becomes a different dependency when the export quality changes; lighting and visible seams can expose a preview-quality mesh |
| POV-Ray finish | POV-Ray 3.8 on macOS; studio rig, radiosity, reflections, glass, extra practical lights, high tessellation | A ray tracer can expose material, tessellation and light-rig assumptions that the interactive preview hides |
| Taste review | A mixed batch of the study and a still-life sample, using a separate review rubric | Technical gates and visual quality are different measurements; a geometry pass is not an aesthetic pass |
| Deployment | DSH 0.3.0-rc.4 and the plugin on two clean Linux hosts | Reproducibility includes the runtime, the standalone MCP peer and the launch instructions, not just the source tree |

The metrics show scale and the kind of evidence we had. They are not a claim
that the field runs are finished or that their scores are objective.

## 2. What held up

**Source over derived data.** Keeping NURBS control nets, SubD cages and Sculta
programs as the sources, with meshes and renders as derived views, made every
later correction possible. A preview mesh could be regenerated; a baked or
flattened-only model could not be inspected or revised in the same way.

**One document, two editors.** The shared revision between chat and Studio
removed the export/import loop. When a correction arrived, the agent and the
human could see the same revision, the same named parts and the same undo
history.

**Checks that return facts, not confidence.** `WT=ok`, `NM=0`, boundary counts,
component counts and scoped file evidence told us what was actually known.
The clean-room benchmark forced us to separate "the model looks good" from
"the session can be reconstructed with the stated inputs."

**Assembly names are APIs.** At 235 and 566 parts, a group path or a part name
is how a human or agent locates anything. Adding native groups, pivots,
membership edits, subtree translation/rotation/scaling and 3DM group/layer
output was more important than generating more raw geometry.

**A finish render is not the asset.** Every useful workflow separated the
model, its evidence images and the final presentation from the GLB. The model
remained inspectable and exportable after the image was made.

## 3. What broke our assumptions

**A preview is not a weak finish; it is a different instrument.** The Studio
PNG is the right tool for checking form, framing and material intent while
modeling. It is not a final ray-traced still. When we re-authored the bedroom
materials in Blender we could get a better photograph, but the material
definitions and light rig lived in a second source. That is useful for a
one-off image and poor as a handoff. The POV-Ray bridge showed a better
boundary: keep the geometry in the live document, export it, and make the
finish stage explicit.

**A clean mesh can still produce a weak image, and a clean image cannot prove a
clean mesh.** The study produced 34 DDG contact warnings even though most were
intentional assembly contacts: knobs meeting panels, chair backs meeting
posts, a bulb meeting a stem. Conversely, a beautiful render of that study
would not prove that it is watertight or within a runtime budget. We had to
stop treating either signal as a verdict.

**Default export quality is an interaction budget, not a finish budget.** The
NURBS tessellation that makes the viewport responsive (8 samples per knot
span, 160 maximum) can show Mach bands and faceted silhouettes in a ray-traced
close-up. The fix is not to raise the viewport cost globally. It is to make
quality a per-export decision. This round adds that control to GLB and POV
exports without touching the cached interactive snapshot.

**Group and instance semantics arrived late.** Complex assemblies made the
need obvious. Base groups and pivots were still being added while real models
already depended on them. The new assembly operations would have saved
rebuilds in the bedroom and landmark sessions. Good model authoring needs good
assembly editing at the same time, not as a later convenience.

**Iteration history was archived by hand.** The bedroom had revision-1 and
revision-2 images; the Qiushi building had v3 and v4 archives. Those archives
were useful, but they lived outside the live document. A first-class checkpoint
or branch mechanism is still missing. The product records linear history well;
it does not yet record "named alternative" well.

**A maker and a critic do different jobs.** The modeling agent is, by design,
optimistic: it builds, checks and finishes. A reviewer must see the target at
the right scale, label Geometry and Render evidence separately, apply hard
gates before scoring, compare candidates, and know when to stop. The separate
review method we developed is not decoration; it is a different role. A product
that only ships more generation tools will keep mistaking whether it can build
something for whether the result works.

**Reproducibility is not a README appendix.** A clean-room run found package
and CLI metadata leaking into the evaluation path even when the model and
dataset were not read. Deployment showed an unwritten peer dependency in a
standalone MCP bridge, and a difference between the host Node version and the
DSH runtime. "It works on this machine" remained a warning, not an acceptance
criterion.

## 4. Four separations to protect

The reflections above can be reduced to four pairs. Every time we collapsed
one of them, a confusing result followed.

1. **Source and derived.** Programs, control nets and cages are the truth;
   meshes, thumbnails and analytics are observations. An analytic result does
   not replace a source edit.
2. **Preview and finish.** Interactive rendering is for deciding; ray-traced
   finishing is for evidence. They need different quality budgets and must be
   labelled differently. The new `.pov` export is a bridge between them, not a
   claim that they are the same stage.
3. **Technical gate and aesthetic judgment.** Watertightness, units, topology,
   support and file freshness are gates. Composition, silhouette, material
   identity and visual hierarchy need a separate scale. A pass in one does not
   excuse a failure in the other.
4. **Maker and reviewer.** Generation and critique need different prompts,
   different evidence and different stopping rules. A review is not just
   another generation pass with more adjectives.

## 5. What this round changes

The 24 commits accumulated since v0.3.0 are the product half of the earlier
practice: Wish reliability, read-only acceptance, view plans, stale-sheet
protection, clean-room packaging, assembly editing, 3DM layers and browser
controls. They are part of the same loop.

This round adds the missing finish handoff:

- `src/core/export/povray.ts` converts the current unified GLB to a
  self-contained POV-Ray 3.8 scene with no Node-only APIs. It is a small,
  testable library, not a second model source.
- `pov` is a first-class export format in Studio, the CLI, the agent tool and
  the REST route. The Studio menu writes the default studio scene; the CLI and
  tool expose camera, floor, background, floor material, glass IOR, studio
  lighting and extra practical lights.
- `tessellation` is a per-export override for GLB and POV only. It builds a
  transient snapshot, so an agent can make a high-resolution finish without
  silently increasing viewport memory or changing the document.
- The `finish` reference topic and [POV-Ray finish guide](POVRAY.md) make the
  stage explicit: POV-Ray is external, the scene is not a render, and a finish
  is not GLB content.
- The new end-to-end tests cover a NURBS + Sculta export, a solid-only
  instance hierarchy, bridge-style flags through the CLI, wrong-format
  options and per-export tessellation without cache mutation.

The review method that grew out of the practice is also published as an
optional project-level skill under `.agents/skills/taste-3d/`: it formalizes
the critic role with gates, multi-view evidence, a 10-item rubric, batch
selection and a POV-Ray finish reference. It remains a source-checkout skill,
not an embedded runtime tool; that distinction keeps the maker and reviewer
roles explicit.

The boundary is deliberate. This release does **not** bundle POV-Ray, invoke
it automatically, add a native camera/light data model, or add PBR textures.
POV-Ray is AGPL-3.0-or-later; keeping it as an explicit external process is
honest about both licensing and capabilities. Calling `.pov` a "render" would
collapse the second separation again.

## 6. What remains open

- Finish: a CLI or Studio "render with POV-Ray" runner, explicit camera and
  light state in the document, emissive/practical lights, textures and a
  material library. The auto-camera's inability to look into an opaque room is
  the first concrete missing control.
- Evidence: manual acceptance of the clean-room baseline, blind reruns with
  stripped package metadata, and a way to verify that an external image came
  from the current scene revision rather than from an earlier export.
- Document iteration: named checkpoints/branches or a comparison workflow, so
  revision-1/revision-2 and v3/v4 do not have to live as manual archives.
- Assembly and kernel boundaries: rotation/scaling of instance-bearing
  subtrees, freeform repetition/membership, exact NURBS trims, and the exact
  cost of approximate booleans.
- Make review a first-class runtime surface: the repository-level `taste-3d`
  skill exists, but it is not yet discoverable from the installed plugin, and
  its scores, evidence and candidate comparisons are not stored beside the
  document.

## 7. How we will judge the next round

The next change should improve one of the four separations without collapsing
another. A new render button is not progress if it makes people forget that an
image is external evidence. A new mesh exporter is not progress if it cannot
be regenerated from the live document. A better score is not progress if the
gate status disappeared.

Concretely, a next finish slice should be judged by:

1. whether the same model, not a re-authored copy, produced the image;
2. whether the camera and lights are visible, versioned data or clearly
   declared settings;
3. whether an independent person can reproduce the `.pov` → PNG path from the
   recorded revision and options; and
4. whether the result is still described as an external finish, with its
   provenance attached.

The through-line from the practice is simple and worth keeping:

> The model is the source. The render is evidence. The review is a role.

## Continue reading

- [Wish reliability](WISH_RELIABILITY.md) and the [Wish evaluation](wish-eval/README.md)
- [Offline finish with POV-Ray](POVRAY.md)
- [taste-3d review skill](../.agents/skills/taste-3d/SKILL.md)
- [Architecture](ARCHITECTURE.md)
- [Changelog](../CHANGELOG.md)

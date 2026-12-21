/**
 * The Wish mode contract.
 *
 * Wish mode is deliberately more than a one-line prompt: it names the
 * deliverable, the category defaults and the acceptance gate. These categories
 * are the product defaults that used to live only in hand-written prompts in
 * the field report. The text here is exposed through the `wish` reference
 * topic and is enforced (where mechanically possible) by the read-only
 * WishCheck report in ./check.ts.
 */

export const WISH_CATEGORY_IDS = ['general', 'landmark', 'plush', 'mechanical', 'vessel'] as const;
export type WishCategory = (typeof WISH_CATEGORY_IDS)[number];


/** How the final visual outcome relates to the model inside the GLB. */
export const WISH_FINISH_STAGES = ['unspecified', 'studio', 'external', 'mixed'] as const;
export type WishFinishStage = (typeof WISH_FINISH_STAGES)[number];

export function isWishFinishStage(value: unknown): value is WishFinishStage {
  return typeof value === 'string' && (WISH_FINISH_STAGES as readonly string[]).includes(value);
}

export interface WishCategorySpec {
  id: WishCategory;
  label: string;
  /** At least one Sculta solid is required for this kind of deliverable. */
  requiresSolid: boolean;
  /** No visible NURBS or SubD source may remain in a final solid deliverable. */
  requiresSolidOnly: boolean;
  /** Defaults to fill before asking the agent to model. */
  defaults: readonly string[];
  /** A fill-in-the-blanks template; keep the phrase "Use mm for all dimensions." when mm is intended. */
  promptTemplate: string;
  /** Default deliverables named by the wish contract. */
  deliverables: readonly string[];
  /** What to look at before calling the wish done. */
  acceptance: readonly string[];
}

export const WISH_CATEGORY_SPECS: Record<WishCategory, WishCategorySpec> = {
  general: {
    id: 'general',
    label: 'General prop / character',
    requiresSolid: false,
    requiresSolidOnly: false,
    defaults: [
      'What the object is, plus two to four features that make it recognizable.',
      'Material and finish; choose a finish the render can visibly demonstrate.',
      'Approximate size and units; use mm unless the document unit says otherwise.',
      'Exclusions: what must not appear (extra props, surroundings, brands).',
    ],
    promptTemplate:
      'Make me a [object] with [2-4 defining features]. Material and finish: [material / finish]. Approximate size: [dimensions or longest edge] in mm. Exclude: [things not wanted]. Use mm for all dimensions.',
    deliverables: ['one 2048×2048 3/4 studio PNG', 'one 2048×2048 labeled turnaround (F/R/B/L) review PNG', 'one GLB'],
    acceptance: [
      'The silhouette and proportions read correctly in the 3/4 view.',
      'Any named finish (glaze, polish, chrome, matte, plush) is visible in the render.',
      'Every delivered solid is watertight and non-manifold-free; every part is named.',
    ],
  },
  landmark: {
    id: 'landmark',
    label: 'Landmark / architectural model',
    requiresSolid: true,
    requiresSolidOnly: false,
    defaults: [
      'One landmark, identified by its most recognizable silhouette and two or three architectural cues.',
      'A defined base and overall size; the gallery default is a thin ink-black stone base, about 200 mm on the longest side.',
      'Exclusions: no surrounding landscape, sky, people, or vehicles.',
      'Silhouette and proportions first; simplify fine detail rather than inventing it.',
    ],
    promptTemplate:
      'Make me a tabletop architectural model of [subject] ([location]): [two to four silhouette-defining features], [material and finish]. Just the building and its base; no [surrounding landscape / sky / people]. Set it on a thin ink-black stone base, about [200] mm along the longest side. Get the silhouette and proportions right first; details can be simplified—it only needs to be recognizable at a glance. Use mm for all dimensions.',
    deliverables: ['one 2048×2048 3/4 studio PNG', 'one 2048×2048 labeled turnaround (F/R/B/L) review PNG', 'one GLB'],
    acceptance: [
      'A standard 3/4 view still reads as the landmark without the prompt.',
      'The base, overall dimensions and exclusions match the wish.',
      'The main building is a validated Sculta solid; visible NURBS/SubD accents, if any, are intentional.',
    ],
  },
  plush: {
    id: 'plush',
    label: 'Plush toy',
    requiresSolid: true,
    requiresSolidOnly: true,
    defaults: [
      'A closed, watertight main body plus separately named sewn-on or attached parts (eyes, nose, pads, trim).',
      'Pose, silhouette, ear/limb proportions and the face are explicit.',
      'A named finish: short-pile plush, suede, velour, or another specific surface.',
      'An explicit overall size; do not leave scale to the agent.',
    ],
    promptTemplate:
      'Make me a plush toy of [animal / character] in a [sitting / standing] pose: [silhouette and limb proportions], [ears, face and tail], [fur / pile texture and colors]. About [size] mm [tall / long]. The main body must be one closed watertight solid; keep the eyes, nose and trim as separate named parts. Exclude: [clothing / accessories / other props]. Use mm for all dimensions.',
    deliverables: ['one 2048×2048 3/4 studio PNG', 'one 2048×2048 labeled turnaround (F/R/B/L) review PNG', 'one GLB'],
    acceptance: [
      'The main body is one connected closed solid and the toy reads as the requested animal.',
      'The requested surface effect is visible; if fur or fuzz is render-only, say so explicitly.',
      'No visible NURBS or SubD source remains unhidden in a final solid deliverable.',
    ],
  },
  mechanical: {
    id: 'mechanical',
    label: 'Mechanical part',
    requiresSolid: true,
    requiresSolidOnly: true,
    defaults: [
      'Function, key dimensions, tolerances and mating surfaces.',
      'Material and finish; call out threads, bores, chamfers and wall thickness when they matter.',
      'A watertight closed solid with consistent winding; separate parts are named.',
      'GLB plus STEP or STL when print or CAD exchange is useful.',
    ],
    promptTemplate:
      'Make me a [part] for [function]: [key design features], [material], [nominal dimensions and tolerances], [thread / clearance requirements]. It must be a watertight closed solid with clean mating faces. Use mm for all dimensions.',
    deliverables: ['one 2048×2048 3/4 studio PNG', 'one 2048×2048 labeled turnaround (F/R/B/L) review PNG', 'one GLB', 'STEP or STL when useful'],
    acceptance: [
      'Dimensions, tolerances, threads and mating features match the brief.',
      'Every part is a watertight, single-component solid unless a multi-shell part is explicitly requested.',
      'No visible NURBS or SubD source remains when a solid-only format is promised.',
    ],
  },
  vessel: {
    id: 'vessel',
    label: 'Vessel / ceramic object',
    requiresSolid: false,
    requiresSolidOnly: false,
    defaults: [
      'Start with a silhouette, not a generic lathe bulb; the built-in Tidal Vessel study is the reference.',
      'Name the finish and any pedestal or accent ring; the render must show the finish.',
      'Document unit mm; decide whether the NURBS source stays visible or is baked.',
      'Keep the profile calm and continuous; the silhouette is the design.',
    ],
    promptTemplate:
      'Make me a [vase / bowl / vessel] using [reference silhouette / the built-in Tidal Vessel study]: [profile and proportions], [finish], [base or ring if wanted], about [size] mm [tall / wide]. Start from the silhouette and keep the profile continuous. Use mm for all dimensions.',
    deliverables: ['one 2048×2048 3/4 studio PNG', 'one 2048×2048 labeled turnaround (F/R/B/L) review PNG', 'one GLB', '3DM when the exact NURBS source matters'],
    acceptance: [
      'The silhouette works in the 3/4 view and the named finish is visible.',
      'Open NURBS sheets are intentional; a closed printable deliverable needs a bake or solid base.',
      'Units and declared deliverables match.',
    ],
  },
};

export function isWishCategory(value: unknown): value is WishCategory {
  return typeof value === 'string' && (WISH_CATEGORY_IDS as readonly string[]).includes(value);
}

export function getWishCategorySpec(value: unknown): WishCategorySpec {
  if (!isWishCategory(value)) {
    throw new Error(`Unknown wish category "${String(value)}" (use ${WISH_CATEGORY_IDS.join(', ')})`);
  }
  return WISH_CATEGORY_SPECS[value];
}

/** Markdown reference returned by tim3d_studio(action="reference", topic="wish"). */
export function wishGuideText(): string {
  const categories = WISH_CATEGORY_IDS.map((id) => {
    const spec = WISH_CATEGORY_SPECS[id];
    const solidRules = [
      spec.requiresSolid ? 'requires at least one Sculta solid' : 'surface-based delivery is allowed',
      spec.requiresSolidOnly ? 'no visible NURBS/SubD sources' : 'visible NURBS/SubD sources are allowed when intentional',
    ].join('; ');
    return [
      `### ${id} — ${spec.label}`,
      `Contract: ${solidRules}.`,
      'Defaults:',
      ...spec.defaults.map((item) => `- ${item}`),
      'Prompt template:',
      '```text',
      spec.promptTemplate,
      '```',
      `Expected deliverables: ${spec.deliverables.join('; ')}.`,
      'Look for:',
      ...spec.acceptance.map((item) => `- ${item}`),
    ].join('\n');
  }).join('\n\n');
  return `# Tim 3D Wish contract

Wish mode is one user message and one validated outcome. Pick the closest category,
fill its template, keep the defaults that are not explicitly overridden, then model.
After modeling, run the read-only acceptance gate:

\`\`\`
tim3d_studio action="check" category="<category>" caseId="<optional eval id>" prompt="<the wish>" finishStage="studio|external|mixed" finishNote="<external finish detail>" renderPath="<png>" multiviewPath="<turnaround.png>" exportPath="<glb>" path="<optional wishcheck.json path>"
\`\`\`

The check proves document-level things: watertight solids, no non-manifold edges,
consistent winding, component groups (multiple components inside grouped detail
parts are reported as informational), visibility of freeform sources, units,
optional size target, declared finish stage, and whether the scene is ready for
solid-only formats. Inspect the primary body for unintended splits; a grouped
set such as eye glints, stickers or columns is legitimate. When renderPath/exportPath
are supplied it records whether those files exist, their size, and whether they are
fresh relative to the document. It does
not judge likeness, composition, or whether a render finish is plausible; inspect the
3/4 render yourself (and prefer a second side/back view when the object is complex).

Use the same discipline in the wish itself: state the object, the identifying
features, the material/finish, the size, and what to exclude. Do not invent a
second question when a sensible default exists; surface the assumption in the
final report instead.

${categories}

## Category selection rules

- Landmark: tabletop architectural model; a solid building plus base. Keep a
  registered NURBS accent only if it is intentional and the note says so.
- Plush: a closed toy; bake every visible NURBS/SubD source before delivery.
- Mechanical: functional, dimensioned, solid-only unless the brief says otherwise.
- Vessel: silhouette-first; NURBS + Sculta are both first-class.
- General: use only the defaults that fit the object.

## Assembly and repetition

For a multi-part product, do not hand-write thousands of coordinates. Use
Sculta's native scene structure: \`group("roof/panels")\` for nested assembly
roots, \`inst(part, at=[...], name="tile", group="...")\` for shared-mesh
copies, \`array\` / \`pattern_linear\` / \`pattern_radial\` for repeated geometry,
and deterministic \`rand(i, seed)\` scatter. Load
\`tim3d_studio(action="reference", topic="assembly")\` for recipes and current
limits. \`tim3d_studio(action="inspect")\` reports the resulting groups and
shared meshes; the Studio objects panel shows the same structure and can edit
base-part membership and group pivots. After creation,
\`tim3d_studio(action="setSolidGroup", ...)\` and \`renameGroup\` are the
structured route for moving named Sculta base parts; \`moveInstances\` moves
instance nodes between groups by rewriting the literal \`group=\` of their
\`inst()\` calls in place. Non-literal group expressions remain manual edits.
\`setGroupPivot\` sets a group's exported origin without changing membership
and also works for instance-bearing groups. WishCheck reports base-solid
counts separately from assembly mesh/instance counts and records each group's
origin.

## Finish contract

Tim 3D Studio treats the live document and its GLB as the canonical 3D deliverable. The default 2048 px 3/4 PNG is a Studio render.

Some wishes intentionally use a separate finishing step — for example procedural fur, a studio background, or a soft contact shadow generated in Cycles or another DCC. That is allowed, but it must be declared:

- \`finishStage="studio"\` means the hero render and the delivered geometry came from Studio-native output.
- \`finishStage="external"\` means the hero render contains an external finishing step that is not present in the GLB. Add a \`finishNote\` naming the tool and effect.
- \`finishStage="mixed"\` means some visual evidence is Studio-native and some is external; describe it in \`finishNote\`.
- Pass \`renderPath\`, \`multiviewPath\` and \`exportPath\` when the files exist. WishCheck records their existence, size and freshness relative to the document; a missing or stale file is called out rather than silently accepted.
- Render the multi-view sheet separately from the 3/4 hero: use the four-side turnaround (front/right/back/left) at 2048 px with labels on, and pass its path as \`multiviewPath\`. Studio embeds a machine-readable view plan (ordered views, label strings, document revision and a SHA-256 digest binding the plan to the PNG pixels). When the host can read the file, WishCheck verifies that plan and records it; when the plan matches the current document, it also re-renders the sheet and compares pixels. Dataset v2.1 requires a verified, labeled turnaround, while v2 accepted either a labeled quad or turnaround. The two paths must differ. The structural 2×2 heuristic still runs, and unmarked external images cannot be semantically verified.

A better hero image is never evidence that the GLB contains that finishing step. If the user wants the finish inside the downloadable asset, that is a separate modeling task (or a future first-class finish stage).

## The three things a Wish report must include

1. What was made, including the overall dimensions and the kernel/part count.
2. The WishCheck result, including every FAIL or WARN, the declared finish stage,
   and whether the promised default deliverables exist on disk.
3. Any assumption or external finishing step (for example, procedural fur in a
   Cycles hero render that is not present in the GLB).
`;
}

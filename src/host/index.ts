/**
 * Tim 3D Studio — DeepSeek Harness host plugin.
 *
 * Mounts:
 *   - tim3d_* agent tools against the shared StudioService,
 *   - /tim3d/* studio transport on the DSH web server (optional service),
 *   - an optional embedded agent skill with the full workflow.
 */

import path from 'node:path';
import { StudioService } from '../service/studio-service.js';
import { registerTim3dTools } from './tools.js';
import { registerTim3dRoutes } from './routes.js';
import { FINISH_GUIDE, INTENT_GUIDE, NURBS_GUIDE, WISH_GUIDE, WORKFLOW_GUIDE } from '../core/manual.js';
import { defaultExportDir, defaultStateDir } from '../service/default-paths.js';

export const name = 'tim3d-studio';
export const inject = ['tools'];

function makeService(): StudioService {
  const stateDir = process.env.TIM3D_STATE_DIR
    ? path.resolve(process.env.TIM3D_STATE_DIR)
    : defaultStateDir();
  const exportDir = process.env.TIM3D_EXPORT_DIR
    ? path.resolve(process.env.TIM3D_EXPORT_DIR)
    : defaultExportDir();
  return new StudioService({ stateDir, exportDir, title: 'Untitled form' });
}

const SKILL_NAME = 'tim-3d-modeling';

const SKILL_DESCRIPTION =
  'Create, edit, inspect and diagnose AI-native 3D models in Tim 3D Studio with DeepSeek Harness: exact rational NURBS surfaces with whole-surface transforms, semantic Catmull–Clark/Loop subdivision surfaces with whole-cage transforms, Sculta watertight solids, native group/instance/pattern assemblies, versioned design features/intents and preflight gates, Wish category templates, multi-view evidence and WishCheck acceptance, read-only mesh/DDG diagnostics, silhouette fitting for live NURBS/SubD parts, live studio, renders, GLB/3DM/STEP export, and render-ready POV-Ray scene exports for external offline finishing.';

export function apply(ctx: any): void {
  const service = makeService();
  registerTim3dTools(ctx, service);

  // The web transport is optional: headless sessions still get the tools.
  ctx.inject(['webServer'], (webCtx: any) => {
    webCtx.effect(() => registerTim3dRoutes(webCtx, service), 'tim3d: routes');
  });

  // Optional embedded skill so the model can load the full workflow on demand.
  ctx.inject(['skills'], (skillsCtx: any) => {
    try {
      skillsCtx.effect(
        () =>
          skillsCtx.skills.register({
            name: SKILL_NAME,
            description: SKILL_DESCRIPTION,
            whenToUse:
              'Use when the user asks for 3D modeling, a one-sentence Wish, freeform surfaces, product/maker forms, NURBS, subdivision surfaces, Sculta solids, mesh/seam/curvature diagnostics, 3DM/GLB/STEP export, offline POV-Ray scene export/finish, or wants the 3D Studio panel driven by the conversation, including grouped or repeated assemblies.',
            source: 'runtime',
            content: `${WORKFLOW_GUIDE}\n\n${INTENT_GUIDE}\n\n${WISH_GUIDE}\n\n${NURBS_GUIDE}\n\n${FINISH_GUIDE}`,
          }),
        'tim3d: skill',
      );
    } catch (error) {
      ctx.logger?.warn?.(`tim3d: embedded skill registration failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  ctx.effect(() => () => service.dispose(), 'tim3d: service cleanup');
  ctx.logger?.info?.('Tim 3D Studio ready');
}

/**
 * Curated starter studies. They exercise the dual kernel: exact rational
 * surfaces from the ZJU kernel and a Sculta solid platform, all in millimetres.
 */

import { createDocument, defaultMaterial, type SceneDocument, type SurfacePart, type Unit } from './document.js';
import { loftSurface, revolveSurface, interpolateSurface } from './nurbs/constructors.js';
import { tessellateSurface } from './nurbs/surface.js';
import type { Vec3 } from './math.js';

export type DemoId = 'aurora' | 'vessel' | 'sail';

export interface DemoResult {
  doc: SceneDocument;
  surfaces: SurfacePart[];
}

function archSection(x: number, yCenter: number, halfWidth: number, baseZ: number, height: number, phase = 0): Vec3[] {
  const pts: Vec3[] = [];
  const count = 11;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = yCenter + (t * 2 - 1) * halfWidth;
    const arch = Math.pow(Math.sin(Math.PI * Math.max(0, Math.min(1, t))), 1.15);
    const wave = 0.06 * height * Math.sin(Math.PI * 2 * t + phase);
    pts.push([x, y, baseZ + (height + wave) * arch]);
  }
  return pts;
}

function now(): string {
  return new Date().toISOString();
}

function surfacePart(
  id: string,
  name: string,
  generator: string,
  surface: SurfacePart['surface'],
  color: string,
  metallic: number,
  roughness: number,
  opacity = 1,
): SurfacePart {
  const ts = now();
  return {
    id,
    name,
    kind: 'nurbs',
    surface,
    material: {
      ...defaultMaterial(0, color),
      metallic,
      roughness,
      opacity,
      name: 'tim3d_surface',
    },
    visible: true,
    generator,
    createdAt: ts,
    updatedAt: ts,
  };
}

function baseDocument(sessionId: string, title: string, unit: Unit): SceneDocument {
  return createDocument(sessionId, title, unit);
}

function aurora(sessionId: string): SceneDocument {
  const doc = baseDocument(sessionId, 'Aurora Canopy', 'mm');
  const sections = [
    archSection(-120, -4, 66, 24, 28, 0.2),
    archSection(-64, 0, 88, 28, 80, -0.3),
    archSection(0, 5, 104, 32, 128, 0.15),
    archSection(64, 0, 86, 28, 84, 0.4),
    archSection(120, -5, 68, 24, 38, -0.1),
  ];
  const canopy = loftSurface(sections, { vSamples: 28 });
  doc.surfaces.push(
    surfacePart('srf_aurora_canopy', 'aurora_canopy', 'loft', canopy, '#D7F261', 0.28, 0.3, 1),
  );
  // A thin horizon ribbon adds scale and a second material note. It is a
  // revolve of a closed elliptical profile (a rational torus-like ribbon).
  const ribbonProfile: [number, number][] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ribbonProfile.push([142 + Math.cos(a) * 4.5, 10 + Math.sin(a) * 4.5]);
  }
  ribbonProfile.push(ribbonProfile[0]!);
  const ribbon = revolveSurface(ribbonProfile, { angleDeg: 360 });
  doc.surfaces.push(
    surfacePart('srf_horizon_ribbon', 'horizon_ribbon', 'revolve', ribbon, '#FF7A59', 0.55, 0.28, 1),
  );
  doc.sculta.blocks.push({
    id: 'blk_aurora_plinth',
    code: [
      'plinth = cyl(150, 16, segs=128, z0=-16)',
      '  | bevel(top_rim, 3, segs=4)',
      '  | mat("basalt", color=(0.11, 0.12, 0.13), metallic=0.15, roughness=0.62)',
    ].join('\n'),
    strict: true,
    label: 'Basalt plinth',
    createdAt: now(),
  });
  doc.unit = 'mm';
  return doc;
}

function vessel(sessionId: string): SceneDocument {
  const doc = baseDocument(sessionId, 'Tidal Vessel', 'mm');
  const profile: [number, number][] = [
    [0, 7],
    [16, 5],
    [38, 2],
    [58, 6],
    [71, 28],
    [79, 70],
    [73, 108],
    [59, 146],
    [49, 166],
    [44, 177],
    [39, 176],
    [37, 161],
    [41, 122],
    [47, 84],
    [43, 44],
    [29, 22],
    [14, 14],
    [0, 14],
  ];
  const body = revolveSurface(profile, { angleDeg: 360 });
  doc.surfaces.push(surfacePart('srf_tidal_vessel', 'tidal_vessel', 'revolve', body, '#F3EEE2', 0.08, 0.26, 1));
  doc.sculta.blocks.push({
    id: 'blk_vessel_base',
    code: [
      'base = cyl(106, 14, segs=128, z0=-14)',
      '  | bevel(top_rim, 2.5, segs=4)',
      '  | mat("ink", color=(0.09, 0.11, 0.14), metallic=0.2, roughness=0.58)',
      'brass_ring = pipe(102, 97.5, 3.2, segs=128, z0=0)',
      '  | mat("brass", color=(0.83, 0.65, 0.35), metallic=0.92, roughness=0.28)',
    ].join('\n'),
    strict: true,
    label: 'Ink plinth and brass ring',
    createdAt: now(),
  });
  return doc;
}

function sail(sessionId: string): SceneDocument {
  const doc = baseDocument(sessionId, 'Solar Sail Study', 'mm');
  const grid: Vec3[][] = [];
  for (let i = 0; i < 7; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j < 7; j++) {
      const u = i / 6;
      const v = j / 6;
      const x = (u - 0.5) * 220;
      const y = (v - 0.5) * 170;
      const saddle = 70 * ((u - 0.5) ** 2 * -1 + (v - 0.5) ** 2) * 4;
      const lift = 42 + 58 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      row.push([x, y, lift + saddle]);
    }
    grid.push(row);
  }
  const surface = interpolateSurface(grid, 3, 3);
  doc.surfaces.push(surfacePart('srf_solar_sail', 'solar_sail', 'grid', surface, '#8CE0D0', 0.42, 0.26, 1));
  doc.sculta.blocks.push({
    id: 'blk_sail_base',
    code: [
      'base = cyl(88, 12, segs=128, z0=-12)',
      '  | bevel(top_rim, 2.5, segs=4)',
      '  | mat("graphite", color=(0.12, 0.13, 0.15), metallic=0.35, roughness=0.48)',
    ].join('\n'),
    strict: true,
    label: 'Graphite plinth',
    createdAt: now(),
  });
  return doc;
}

export function buildDemo(sessionId: string, demo: DemoId): SceneDocument {
  switch (demo) {
    case 'vessel':
      return vessel(sessionId);
    case 'sail':
      return sail(sessionId);
    case 'aurora':
    default:
      return aurora(sessionId);
  }
}

/** Used by the host to guard that demo surfaces are valid before publishing. */
export function demoTriangleCount(doc: SceneDocument): number {
  let count = 0;
  for (const part of doc.surfaces) {
    count += Math.floor(tessellateSurface(part.surface).indices.length / 3);
  }
  return count;
}

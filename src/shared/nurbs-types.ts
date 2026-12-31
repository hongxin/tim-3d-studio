import type { Vec3 } from './math-types.js';

/** Exact rational NURBS control net and its derived quality summary. */
export interface NurbsSurface {
  degreeU: number;
  degreeV: number;
  knotsU: number[];
  knotsV: number[];
  controlPoints: Vec3[][];
  weights: number[][];
}

export interface SurfaceQuality {
  area: number;
  bboxMin: Vec3;
  bboxMax: Vec3;
  size: Vec3;
  gaussian: { min: number; max: number; mean: number; maxAbs: number; samples: number };
  meanCurvature: { min: number; max: number; mean: number; maxAbs: number; samples: number };
  /**
   * Principal curvature diagnostics, including the VDA-style minimum radius
   * criterion. Radii are null when a sampled surface is planar (zero curvature)
   * or too degenerate to define them; design-intent evaluation rejects the
   * latter instead of treating it as an infinite radius.
   */
  principalCurvature: {
    min: number;
    max: number;
    maxAbs: number;
    minRadius: number | null;
    minRadiusPoint: Vec3 | null;
    samples: number;
  };
  /**
   * Informational world-Z section diagnostic for horizontal panels. At each
   * sampled U row the V midpoint is compared with the highest samples on
   * either side of it. Positive `maxCenterDrop` means the middle of the
   * surface is lower than both sides, i.e. a transverse trough. It is a
   * design-intent read-out, not a fairness or continuity error.
   */
  transverseCrown: {
    maxCenterDrop: number;
    maxCenterDropAt: Vec3 | null;
    maxCenterDropU: number | null;
    samples: number;
  };
  degenerateSamples: number;
  closedU: boolean;
  closedV: boolean;
  /** True when the parameter rectangle has no open boundary edges (closed seams or collapsed poles). */
  boundaryClosed: boolean;
  continuityU: { min: number; internal: Array<{ value: number; multiplicity: number; continuity: number }> };
  continuityV: { min: number; internal: Array<{ value: number; multiplicity: number; continuity: number }> };
  controlNet: { u: number; v: number };
  degree: { u: number; v: number };
}

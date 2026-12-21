/**
 * Object-level affine transforms for freeform parts.
 *
 * NURBS control points and SubD cage vertices are transformed in model space.
 * Weights, knots, topology and tags are unchanged, so this is exactly the same
 * shape as applying the affine map to every evaluated point. The default pivot
 * is the bounding-box center of the current control net/cage; pass an explicit
 * pivot to rotate or scale about another point (for example [0,0,0]).
 */

import {
  add,
  isVec3,
  mul,
  radians,
  rotateAroundAxis,
  sub,
  type Vec3,
} from './math.js';

export interface FreeformTransformInput {
  translate?: unknown;
  rotateDeg?: unknown;
  /** Positive uniform number or [sx,sy,sz]. Negative/reflecting maps are rejected because they would flip orientation. */
  scale?: unknown;
  pivot?: unknown;
}

export interface FreeformTransform {
  translate: Vec3;
  rotateDeg: Vec3;
  scale: Vec3;
  pivot?: Vec3;
}

const IDENTITY_SCALE: Vec3 = [1, 1, 1];
const ZERO: Vec3 = [0, 0, 0];

function finiteVec3(value: unknown, label: string): Vec3 {
  if (!isVec3(value) || value.some((component) => !Number.isFinite(component))) {
    throw new Error(`${label} must be a finite [x,y,z] vector`);
  }
  return [value[0], value[1], value[2]];
}

export function hasTransformInput(input: FreeformTransformInput): boolean {
  return input.translate !== undefined || input.rotateDeg !== undefined || input.scale !== undefined;
}

/** Validate an edit op's transform fields and normalize defaults. */
export function parseFreeformTransform(input: FreeformTransformInput): FreeformTransform {
  if (!hasTransformInput(input)) {
    throw new Error('transform requires at least one of translate, rotateDeg or scale');
  }
  const translate = input.translate === undefined
    ? ([...ZERO] as Vec3)
    : finiteVec3(input.translate, 'transform.translate');
  const rotateDeg = input.rotateDeg === undefined
    ? ([...ZERO] as Vec3)
    : finiteVec3(input.rotateDeg, 'transform.rotateDeg');
  let scaleValue: Vec3;
  if (input.scale === undefined) scaleValue = [...IDENTITY_SCALE] as Vec3;
  else if (typeof input.scale === 'number') {
    if (!Number.isFinite(input.scale)) throw new Error('transform.scale must be finite');
    scaleValue = [input.scale, input.scale, input.scale];
  } else {
    scaleValue = finiteVec3(input.scale, 'transform.scale');
  }
  if (scaleValue.some((factor) => factor <= 0)) {
    throw new Error('transform.scale factors must be finite and > 0 (negative scaling is not supported)');
  }
  const pivot = input.pivot === undefined ? undefined : finiteVec3(input.pivot, 'transform.pivot');
  return {
    translate,
    rotateDeg,
    scale: scaleValue,
    ...(pivot !== undefined ? { pivot } : {}),
  };
}

/** Bounding-box center used as the default object-level pivot. */
export function pointsCenter(points: readonly Vec3[]): Vec3 {
  if (points.length === 0) throw new Error('An empty control net/cage has no center');
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, point[k]!);
      max[k] = Math.max(max[k]!, point[k]!);
    }
  }
  return [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
}

/**
 * Apply scale, then X/Y/Z rotation (right-hand rule, in that order), then
 * translation, all around `pivot`.
 */
export function applyFreeformTransform(point: Vec3, transform: FreeformTransform, pivot: Vec3): Vec3 {
  let q = sub(point, pivot);
  q = mul(q, transform.scale);
  const [rx, ry, rz] = transform.rotateDeg;
  if (rx !== 0) q = rotateAroundAxis(q, [1, 0, 0], radians(rx));
  if (ry !== 0) q = rotateAroundAxis(q, [0, 1, 0], radians(ry));
  if (rz !== 0) q = rotateAroundAxis(q, [0, 0, 1], radians(rz));
  return add(add(q, pivot), transform.translate);
}

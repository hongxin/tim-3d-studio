/**
 * N1-e solid-to-solid containment sampling.
 *
 * For every unordered pair of closed, manifold, consistently oriented parts,
 * classify a deterministic subset of each part's vertices against the other
 * part's triangle soup by generalized winding number. This is a bounded sample
 * diagnostic for nested/overlapping solids, not a Boolean containment graph,
 * not an inside/outside volume fill, and not a substitute for Sculta CSG.
 */

import { classifyPointInTriangleSoup, type ContainmentTriangle } from '../mesh/containment.js';
import type { MeshSourceKind } from '../mesh/mesh.js';
import type { Vec3 } from '../math.js';
import type { MeshAnalysisResult } from './analyze.js';

export interface DdgContainmentDirection {
  samples: number;
  insideTarget: number;
  outsideTarget: number;
  ambiguousTarget: number;
  insideFraction: number;
}

export interface DdgContainmentPair {
  a: string;
  b: string;
  sourceKindA: MeshSourceKind;
  sourceKindB: MeshSourceKind;
  aInsideB: DdgContainmentDirection;
  bInsideA: DdgContainmentDirection;
}

export interface DdgContainmentReport {
  vertexSampleLimit: number;
  eligibleParts: number;
  pairs: DdgContainmentPair[];
}

export interface DdgContainmentOptions {
  /** Maximum vertices sampled per source part (default 64). */
  vertexSampleLimit?: number;
}

interface TriangulatedTarget {
  label: string;
  sourceKind: MeshSourceKind;
  triangles: ContainmentTriangle[];
  min: Vec3;
  max: Vec3;
}

function sideTestAvailable(result: MeshAnalysisResult): boolean {
  return result.topology.summary.closed && result.topology.summary.manifold && result.topology.summary.inconsistentWindingEdges === 0;
}

function triangleSoup(result: MeshAnalysisResult): ContainmentTriangle[] {
  const triangles: ContainmentTriangle[] = [];
  const { positions } = result.mesh;
  for (let offset = 0; offset + 2 < result.mesh.indices.length; offset += 3) {
    const ia = result.mesh.indices[offset]!;
    const ib = result.mesh.indices[offset + 1]!;
    const ic = result.mesh.indices[offset + 2]!;
    triangles.push({
      a: [positions[ia * 3]!, positions[ia * 3 + 1]!, positions[ia * 3 + 2]!],
      b: [positions[ib * 3]!, positions[ib * 3 + 1]!, positions[ib * 3 + 2]!],
      c: [positions[ic * 3]!, positions[ic * 3 + 1]!, positions[ic * 3 + 2]!],
    });
  }
  return triangles;
}

function targetFor(result: MeshAnalysisResult): TriangulatedTarget {
  const triangles = triangleSoup(result);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const triangle of triangles) {
    for (const point of [triangle.a, triangle.b, triangle.c]) {
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis]!, point[axis]!);
        max[axis] = Math.max(max[axis]!, point[axis]!);
      }
    }
  }
  return { label: result.mesh.label, sourceKind: result.mesh.source.kind, triangles, min, max };
}

function sampleVertexIndices(vertexCount: number, limit: number): number[] {
  if (vertexCount <= limit) return Array.from({ length: vertexCount }, (_, index) => index);
  return Array.from({ length: limit }, (_, index) => Math.floor((index * vertexCount) / limit));
}

function insideBox(point: Vec3, target: TriangulatedTarget): boolean {
  return point[0] >= target.min[0] && point[0] <= target.max[0]
    && point[1] >= target.min[1] && point[1] <= target.max[1]
    && point[2] >= target.min[2] && point[2] <= target.max[2];
}

function classifySourceAgainstTarget(source: MeshAnalysisResult, target: TriangulatedTarget, sampleLimit: number): DdgContainmentDirection {
  const indices = sampleVertexIndices(source.mesh.positions.length / 3, sampleLimit);
  const positions = source.mesh.positions;
  let insideTarget = 0;
  let outsideTarget = 0;
  let ambiguousTarget = 0;
  for (const index of indices) {
    const point: Vec3 = [positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!];
    if (!insideBox(point, target)) {
      outsideTarget += 1;
      continue;
    }
    const classification = classifyPointInTriangleSoup(point, target.triangles);
    if (classification === 'inside') insideTarget += 1;
    else if (classification === 'outside') outsideTarget += 1;
    else ambiguousTarget += 1;
  }
  return {
    samples: indices.length,
    insideTarget,
    outsideTarget,
    ambiguousTarget,
    insideFraction: indices.length > 0 ? insideTarget / indices.length : 0,
  };
}

/**
 * Analyze vertex-sample containment for all unordered pairs of closed,
 * manifold, consistently oriented parts. Pairs are reported only when at least
 * one source vertex is classified inside the other part.
 */
export function analyzeSolidContainment(
  results: MeshAnalysisResult[],
  options: DdgContainmentOptions = {},
): DdgContainmentReport {
  const sampleLimit = options.vertexSampleLimit ?? 64;
  if (!Number.isInteger(sampleLimit) || sampleLimit < 1) {
    throw new Error('containment vertex sample limit must be a positive integer');
  }
  const eligible = results.filter(sideTestAvailable);
  const targets = eligible.map(targetFor);
  const pairs: DdgContainmentPair[] = [];
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < eligible.length; j++) {
      const a = eligible[i]!;
      const b = eligible[j]!;
      const aInsideB = classifySourceAgainstTarget(a, targets[j]!, sampleLimit);
      const bInsideA = classifySourceAgainstTarget(b, targets[i]!, sampleLimit);
      if (aInsideB.insideTarget === 0 && bInsideA.insideTarget === 0) continue;
      pairs.push({
        a: a.mesh.label,
        b: b.mesh.label,
        sourceKindA: a.mesh.source.kind,
        sourceKindB: b.mesh.source.kind,
        aInsideB,
        bInsideA,
      });
    }
  }
  pairs.sort((left, right) => {
    const leftScore = Math.max(left.aInsideB.insideFraction, left.bInsideA.insideFraction);
    const rightScore = Math.max(right.aInsideB.insideFraction, right.bInsideA.insideFraction);
    return rightScore - leftScore || left.a.localeCompare(right.a) || left.b.localeCompare(right.b);
  });
  return { vertexSampleLimit: sampleLimit, eligibleParts: eligible.length, pairs };
}

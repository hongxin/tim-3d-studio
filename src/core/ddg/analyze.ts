/**
 * DDG P0: read-only geometric analysis of a triangle mesh.
 *
 * Conventions (document these in any report that uses the numbers):
 * - Stiffness matrix: L_ij = -(1/2)(cot α + cot β) for an edge (i,j),
 *   L_ii = sum_j -L_ij. It is the piecewise-linear FE stiffness (positive
 *   semi-definite), so L * 1 = 0. The classical Laplace-Beltrami operator is
 *   approximately -mass^{-1} L with lumped barycentric mass A_i.
 * - Mean curvature magnitude: H_i = |(L p)_i| / (2 A_i), where A_i is the
 *   barycentric vertex area (sum of incident triangle areas / 3). This
 *   reproduces the usual 1/(4 A_i) form of the discrete mean curvature normal.
 * - Gaussian curvature: (2π - Σ angles)/A_i at interior vertices and
 *   (π - Σ angles)/A_i at boundary vertices. The integrated angle defect is
 *   exact for a closed polyhedron; the Gauss-Bonnet residual is reported only
 *   for closed manifold meshes.
 * - Boundary/non-manifold values are reported but may not be geometrically
 *   meaningful; consumers must inspect the topology summary before using them.
 */

import type { Unit } from '../document.js';
import { cross, dot, len, normalize, sub, type Vec3 } from '../math.js';
import { assertAnalysisMesh, type AnalysisMesh, type MeshSourceInfo, meshBounds, meshBoundsDiagonal } from '../mesh/mesh.js';
import { MeshTopology, type TopologySummary } from '../mesh/topology.js';
import { SparseMatrixBuilder, sparseMatVec, sparseNonZeroCount, sparseRowSumMaxAbs, type SparseMatrix } from './sparse.js';

export interface NumericStats {
  count: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  maxAbs: number | null;
}

export interface MeshAnalysisFields {
  faceNormals: Float64Array;
  vertexNormals: Float64Array;
  vertexArea: Float64Array;
  angleDefect: Float64Array;
  gaussian: Float64Array;
  meanCurvature: Float64Array;
  faceAreas: Float64Array;
  faceMinAngleDeg: Float64Array;
  faceQuality: Float64Array;
}

export interface MeshAnalysisSummary {
  id: string;
  label: string;
  unit: Unit;
  source: MeshSourceInfo;
  topology: TopologySummary;
  area: number;
  bboxMin: Vec3;
  bboxMax: Vec3;
  size: Vec3;
  zeroAreaFaces: number;
  sliverFaces: number;
  triangleQuality: {
    min: number;
    max: number;
    mean: number;
    minAngleDeg: number;
  };
  curvature: {
    gaussian: NumericStats;
    meanCurvature: NumericStats;
    interiorOnly: boolean;
    totalAngleDefect: number;
    gaussBonnetResidual: number | null;
  };
  laplacian: {
    rows: number;
    cols: number;
    nonZeros: number;
    rowSumMaxAbs: number;
    constantResidualMaxAbs: number;
    negativeCotanFraction: number;
    edgeWeightMin: number;
    edgeWeightMax: number;
  };
}

export interface MeshAnalysisResult {
  mesh: AnalysisMesh;
  topology: MeshTopology;
  fields: MeshAnalysisFields;
  summary: MeshAnalysisSummary;
}

interface BuiltGeometry {
  stiffness: SparseMatrix;
  edgeWeights: Float64Array;
  vertexArea: Float64Array;
  angleSum: Float64Array;
  faceNormals: Float64Array;
  vertexNormals: Float64Array;
  faceAreas: Float64Array;
  faceMinAngleDeg: Float64Array;
  faceQuality: Float64Array;
  zeroAreaFaces: number;
  sliverFaces: number;
  totalArea: number;
  qualityMin: number;
  qualityMax: number;
  qualityMean: number;
  minAngleDeg: number;
  areaEpsilon: number;
  negativeCotanFraction: number;
  edgeWeightMin: number;
  edgeWeightMax: number;
  rowSumMaxAbs: number;
  constantResidualMaxAbs: number;
}

function statsFrom(values: Float64Array, exclude?: Uint8Array): NumericStats {
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let maxAbs = 0;
  for (let i = 0; i < values.length; i++) {
    if (exclude?.[i]) continue;
    const value = values[i]!;
    if (!Number.isFinite(value)) continue;
    count += 1;
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
    maxAbs = Math.max(maxAbs, Math.abs(value));
  }
  if (count === 0) return { count: 0, min: null, max: null, mean: null, maxAbs: null };
  return { count, min, max, mean: sum / count, maxAbs };
}

function computeMeshGeometry(mesh: AnalysisMesh, topology: MeshTopology): BuiltGeometry {
  const vertexCount = mesh.positions.length / 3;
  const faceCount = mesh.indices.length / 3;
  const diagonal = meshBoundsDiagonal(mesh);
  // Scale-aware zero-area threshold. It is only a guard against degenerate
  // arithmetic; a sliver above this threshold is still reported by quality.
  const areaEpsilon = Math.max((diagonal * 1e-7) ** 2, Number.MIN_VALUE);
  const faceNormals = new Float64Array(faceCount * 3);
  const normalAccum = new Float64Array(vertexCount * 3);
  const vertexArea = new Float64Array(vertexCount);
  const angleSum = new Float64Array(vertexCount);
  const faceAreas = new Float64Array(faceCount);
  const faceMinAngleDeg = new Float64Array(faceCount);
  const faceQuality = new Float64Array(faceCount);
  const edgeWeights = new Float64Array(topology.edgeCount);
  let zeroAreaFaces = 0;
  let sliverFaces = 0;
  let totalArea = 0;
  let qualityMin = Infinity;
  let qualityMax = -Infinity;
  let qualitySum = 0;
  let qualityCount = 0;
  let worstMinAngle = Infinity;
  const point = (vertex: number): Vec3 => [mesh.positions[vertex * 3]!, mesh.positions[vertex * 3 + 1]!, mesh.positions[vertex * 3 + 2]!];

  for (let face = 0; face < faceCount; face++) {
    const a = mesh.indices[face * 3]!;
    const b = mesh.indices[face * 3 + 1]!;
    const c = mesh.indices[face * 3 + 2]!;
    const base = face * 3;
    const pa = point(a);
    const pb = point(b);
    const pc = point(c);
    const ab = sub(pb, pa);
    const ac = sub(pc, pa);
    const cr = cross(ab, ac);
    const doubleArea = len(cr);
    const area = doubleArea * 0.5;
    faceAreas[face] = area;
    if (!(area > areaEpsilon) || !Number.isFinite(area)) {
      zeroAreaFaces += 1;
      faceQuality[face] = 0;
      faceMinAngleDeg[face] = 0;
      continue;
    }
    totalArea += area;
    faceNormals[face * 3] = cr[0] / doubleArea;
    faceNormals[face * 3 + 1] = cr[1] / doubleArea;
    faceNormals[face * 3 + 2] = cr[2] / doubleArea;
    for (const vertex of [a, b, c]) {
      normalAccum[vertex * 3] = normalAccum[vertex * 3]! + cr[0];
      normalAccum[vertex * 3 + 1] = normalAccum[vertex * 3 + 1]! + cr[1];
      normalAccum[vertex * 3 + 2] = normalAccum[vertex * 3 + 2]! + cr[2];
      vertexArea[vertex] = vertexArea[vertex]! + area / 3;
    }
    const ba = sub(pa, pb);
    const bc = sub(pc, pb);
    const ca = sub(pa, pc);
    const cb = sub(pb, pc);
    const angleA = Math.atan2(doubleArea, dot(ab, ac));
    const angleB = Math.atan2(doubleArea, dot(ba, bc));
    const angleC = Math.atan2(doubleArea, dot(ca, cb));
    angleSum[a] = angleSum[a]! + angleA;
    angleSum[b] = angleSum[b]! + angleB;
    angleSum[c] = angleSum[c]! + angleC;
    const cotA = dot(ab, ac) / doubleArea;
    const cotB = dot(ba, bc) / doubleArea;
    const cotC = dot(ca, cb) / doubleArea;
    edgeWeights[topology.edgeOfHalfEdge[base + 1]!] = edgeWeights[topology.edgeOfHalfEdge[base + 1]!]! + cotA;
    edgeWeights[topology.edgeOfHalfEdge[base + 2]!] = edgeWeights[topology.edgeOfHalfEdge[base + 2]!]! + cotB;
    edgeWeights[topology.edgeOfHalfEdge[base]!] = edgeWeights[topology.edgeOfHalfEdge[base]!]! + cotC;
    const minAngleDeg = Math.min(angleA, angleB, angleC) * (180 / Math.PI);
    faceMinAngleDeg[face] = minAngleDeg;
    const ab2 = dot(ab, ab);
    const bc2 = dot(bc, bc);
    const ca2 = dot(ca, ca);
    const quality = (4 * Math.sqrt(3) * area) / (ab2 + bc2 + ca2);
    faceQuality[face] = Number.isFinite(quality) ? quality : 0;
    qualityMin = Math.min(qualityMin, quality);
    qualityMax = Math.max(qualityMax, quality);
    qualitySum += quality;
    qualityCount += 1;
    worstMinAngle = Math.min(worstMinAngle, minAngleDeg);
    if (quality < 0.1 || minAngleDeg < 5) sliverFaces += 1;
  }

  const vertexNormals = new Float64Array(vertexCount * 3);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const n = normalize([
      normalAccum[vertex * 3]!,
      normalAccum[vertex * 3 + 1]!,
      normalAccum[vertex * 3 + 2]!,
    ]);
    vertexNormals[vertex * 3] = n[0];
    vertexNormals[vertex * 3 + 1] = n[1];
    vertexNormals[vertex * 3 + 2] = n[2];
  }
  const builder = new SparseMatrixBuilder(vertexCount, vertexCount);
  for (let edge = 0; edge < topology.edgeCount; edge++) {
    const a = topology.edgeA[edge]!;
    const b = topology.edgeB[edge]!;
    if (a === b) continue;
    const w = edgeWeights[edge]!;
    if (w === 0) continue;
    builder.add(a, a, 0.5 * w);
    builder.add(b, b, 0.5 * w);
    builder.add(a, b, -0.5 * w);
    builder.add(b, a, -0.5 * w);
  }
  const stiffness = builder.build();
  const ones = new Float64Array(vertexCount);
  ones.fill(1);
  const residual = sparseMatVec(stiffness, ones);
  let constantResidualMaxAbs = 0;
  for (const value of residual) constantResidualMaxAbs = Math.max(constantResidualMaxAbs, Math.abs(value));
  let edgeWeightMin = Infinity;
  let edgeWeightMax = -Infinity;
  let negativeEdges = 0;
  for (const w of edgeWeights) {
    edgeWeightMin = Math.min(edgeWeightMin, w);
    edgeWeightMax = Math.max(edgeWeightMax, w);
    if (w < 0) negativeEdges += 1;
  }

  return {
    stiffness,
    edgeWeights,
    vertexArea,
    angleSum,
    faceNormals,
    vertexNormals,
    faceAreas,
    faceMinAngleDeg,
    faceQuality,
    zeroAreaFaces,
    sliverFaces,
    totalArea,
    qualityMin: qualityCount > 0 ? qualityMin : 0,
    qualityMax: qualityCount > 0 ? qualityMax : 0,
    qualityMean: qualityCount > 0 ? qualitySum / qualityCount : 0,
    minAngleDeg: qualityCount > 0 ? Math.min(worstMinAngle, 180) : 180,
    areaEpsilon,
    negativeCotanFraction: topology.edgeCount > 0 ? negativeEdges / topology.edgeCount : 0,
    edgeWeightMin: topology.edgeCount > 0 ? edgeWeightMin : 0,
    edgeWeightMax: topology.edgeCount > 0 ? edgeWeightMax : 0,
    rowSumMaxAbs: sparseRowSumMaxAbs(stiffness),
    constantResidualMaxAbs,
  };
}

/**
 * Analyze a triangle mesh in model space. Topology is built when not supplied;
 * every output is derived and no input data is modified.
 */
export function analyzeMesh(mesh: AnalysisMesh, topology?: MeshTopology): MeshAnalysisResult {
  assertAnalysisMesh(mesh);
  if (mesh.indices.length === 0) throw new Error(`Mesh "${mesh.label}" has no triangles`);
  const graph = topology ?? new MeshTopology(mesh.positions.length / 3, mesh.indices);
  if (graph.vertexCount !== mesh.positions.length / 3 || graph.faceCount !== mesh.indices.length / 3) {
    throw new Error('Supplied topology does not match mesh dimensions');
  }
  const geometry = computeMeshGeometry(mesh, graph);
  const vertexCount = mesh.positions.length / 3;
  const gaussian = new Float64Array(vertexCount);
  const meanCurvature = new Float64Array(vertexCount);
  const angleDefect = new Float64Array(vertexCount);
  const positionX = new Float64Array(vertexCount);
  const positionY = new Float64Array(vertexCount);
  const positionZ = new Float64Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    positionX[i] = mesh.positions[i * 3]!;
    positionY[i] = mesh.positions[i * 3 + 1]!;
    positionZ[i] = mesh.positions[i * 3 + 2]!;
  }
  const lx = sparseMatVec(geometry.stiffness, positionX);
  const ly = sparseMatVec(geometry.stiffness, positionY);
  const lz = sparseMatVec(geometry.stiffness, positionZ);
  let totalAngleDefect = 0;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const area = geometry.vertexArea[vertex]!;
    const target = graph.boundaryVertex[vertex] ? Math.PI : 2 * Math.PI;
    const defect = target - geometry.angleSum[vertex]!;
    angleDefect[vertex] = defect;
    if (area > geometry.areaEpsilon) {
      gaussian[vertex] = defect / area;
      // Stiffness is the PSD operator approximating -Δ. With barycentric mass
      // A_i, it approximates 2 H n; therefore H = |L p| / (2 A_i).
      meanCurvature[vertex] = Math.hypot(lx[vertex]!, ly[vertex]!, lz[vertex]!) / (2 * area);
      totalAngleDefect += defect;
    } else {
      gaussian[vertex] = Number.NaN;
      meanCurvature[vertex] = Number.NaN;
    }
  }
  const bounds = meshBounds(mesh);
  const gaussBonnetResidual = graph.summary.closed && graph.summary.manifold
    ? totalAngleDefect - 2 * Math.PI * graph.summary.eulerCharacteristic
    : null;
  const summary: MeshAnalysisSummary = {
    id: mesh.id,
    label: mesh.label,
    unit: mesh.unit,
    source: mesh.source,
    topology: graph.summary,
    area: geometry.totalArea,
    bboxMin: bounds.min,
    bboxMax: bounds.max,
    size: bounds.size,
    zeroAreaFaces: geometry.zeroAreaFaces,
    sliverFaces: geometry.sliverFaces,
    triangleQuality: {
      min: geometry.qualityMin,
      max: geometry.qualityMax,
      mean: geometry.qualityMean,
      minAngleDeg: geometry.minAngleDeg,
    },
    curvature: {
      gaussian: statsFrom(gaussian, graph.boundaryVertex),
      meanCurvature: statsFrom(meanCurvature, graph.boundaryVertex),
      interiorOnly: true,
      totalAngleDefect,
      gaussBonnetResidual,
    },
    laplacian: {
      rows: geometry.stiffness.rows,
      cols: geometry.stiffness.cols,
      nonZeros: sparseNonZeroCount(geometry.stiffness),
      rowSumMaxAbs: geometry.rowSumMaxAbs,
      constantResidualMaxAbs: geometry.constantResidualMaxAbs,
      negativeCotanFraction: geometry.negativeCotanFraction,
      edgeWeightMin: geometry.edgeWeightMin,
      edgeWeightMax: geometry.edgeWeightMax,
    },
  };
  return {
    mesh,
    topology: graph,
    fields: {
      faceNormals: geometry.faceNormals,
      vertexNormals: geometry.vertexNormals,
      vertexArea: geometry.vertexArea,
      angleDefect,
      gaussian,
      meanCurvature,
      faceAreas: geometry.faceAreas,
      faceMinAngleDeg: geometry.faceMinAngleDeg,
      faceQuality: geometry.faceQuality,
    },
    summary,
  };
}

/**
 * Convenience assembly API for callers that only need the cotan stiffness and
 * edge weights. Uses the same sign convention as analyzeMesh().
 */
export function cotanStiffness(mesh: AnalysisMesh, topology?: MeshTopology): {
  stiffness: SparseMatrix;
  edgeWeights: Float64Array;
  vertexArea: Float64Array;
  zeroAreaFaces: number;
  topology: MeshTopology;
} {
  assertAnalysisMesh(mesh);
  if (mesh.indices.length === 0) throw new Error(`Mesh "${mesh.label}" has no triangles`);
  const graph = topology ?? new MeshTopology(mesh.positions.length / 3, mesh.indices);
  const geometry = computeMeshGeometry(mesh, graph);
  return {
    stiffness: geometry.stiffness,
    edgeWeights: geometry.edgeWeights,
    vertexArea: geometry.vertexArea,
    zeroAreaFaces: geometry.zeroAreaFaces,
    topology: graph,
  };
}

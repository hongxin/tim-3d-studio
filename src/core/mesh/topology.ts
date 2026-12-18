/**
 * Half-edge connectivity and topology diagnostics for triangle meshes.
 *
 * P0 scope: manifold/diagnostic checks and stable adjacency for DDG operators.
 * It does not attempt to repair non-manifold input or orient faces.
 */

export interface TopologySummary {
  vertexCount: number;
  referencedVertexCount: number;
  isolatedVertices: number;
  faceCount: number;
  edgeCount: number;
  halfEdgeCount: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  inconsistentWindingEdges: number;
  degenerateFaces: number;
  nonManifoldVertices: number;
  boundaryLoops: number;
  boundaryGraphValid: boolean;
  components: number;
  eulerCharacteristic: number;
  genus: number | null;
  closed: boolean;
  manifold: boolean;
}

class UnionFind {
  private readonly parent: number[];
  private readonly rank: Uint8Array;

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Uint8Array(size);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root]! !== root) root = this.parent[root]!;
    let current = x;
    while (this.parent[current]! !== current) {
      const next = this.parent[current]!;
      this.parent[current] = root;
      current = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    let ra = this.find(a);
    let rb = this.find(b);
    if (ra === rb) return;
    if (this.rank[ra]! < this.rank[rb]!) {
      [ra, rb] = [rb, ra];
    }
    this.parent[rb] = ra;
    if (this.rank[ra] === this.rank[rb]) this.rank[ra]! += 1;
  }
}

type EdgeRef = { a: number; b: number; halfEdges: number[] };

export class MeshTopology {
  readonly vertexCount: number;
  readonly faceCount: number;
  readonly halfEdgeCount: number;
  readonly edgeCount: number;
  /** Half-edge origin/destination vertex. Face f owns half-edges 3f..3f+2. */
  readonly from: Uint32Array;
  readonly to: Uint32Array;
  /** Opposite half-edge for manifold edges; -1 for boundary or ambiguous edges. */
  readonly twin: Int32Array;
  readonly edgeOfHalfEdge: Uint32Array;
  readonly edgeA: Uint32Array;
  readonly edgeB: Uint32Array;
  readonly boundaryEdgeIds: Uint32Array;
  readonly boundaryVertex: Uint8Array;
  readonly faceComponent: Uint32Array;
  readonly components: number;
  readonly summary: TopologySummary;

  constructor(vertexCount: number, indices: Uint32Array) {
    if (!Number.isInteger(vertexCount) || vertexCount < 0) throw new Error('Mesh vertex count must be a non-negative integer');
    if (indices.length % 3 !== 0) throw new Error('Triangle index buffer length must be a multiple of 3');
    const faceCount = Math.floor(indices.length / 3);
    const halfEdgeCount = faceCount * 3;
    const from = new Uint32Array(halfEdgeCount);
    const to = new Uint32Array(halfEdgeCount);
    const edgeOfHalfEdge = new Uint32Array(halfEdgeCount);
    const edgeMap = new Map<string, number>();
    const edgeRefs: EdgeRef[] = [];
    const usedVertex = new Uint8Array(vertexCount);
    let degenerateFaces = 0;

    const vertexAt = (index: number): number => {
      const value = indices[index]!;
      if (value >= vertexCount) throw new Error(`Triangle index ${value} is outside ${vertexCount} vertices`);
      return value;
    };

    for (let face = 0; face < faceCount; face++) {
      const a = vertexAt(face * 3);
      const b = vertexAt(face * 3 + 1);
      const c = vertexAt(face * 3 + 2);
      if (a === b || b === c || a === c) degenerateFaces += 1;
      usedVertex[a] = 1;
      usedVertex[b] = 1;
      usedVertex[c] = 1;
      const faceVertices = [a, b, c] as const;
      const base = face * 3;
      for (let corner = 0; corner < 3; corner++) {
        const u = faceVertices[corner]!;
        const v = faceVertices[(corner + 1) % 3]!;
        const halfEdge = base + corner;
        from[halfEdge] = u;
        to[halfEdge] = v;
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        let edgeId = edgeMap.get(key);
        if (edgeId === undefined) {
          edgeId = edgeRefs.length;
          edgeMap.set(key, edgeId);
          edgeRefs.push({ a: Math.min(u, v), b: Math.max(u, v), halfEdges: [] });
        }
        edgeOfHalfEdge[halfEdge] = edgeId;
        edgeRefs[edgeId]!.halfEdges.push(halfEdge);
      }
    }

    const twin = new Int32Array(halfEdgeCount).fill(-1);
    const boundaryEdgeList: number[] = [];
    let nonManifoldEdges = 0;
    let inconsistentWindingEdges = 0;
    for (let edgeId = 0; edgeId < edgeRefs.length; edgeId++) {
      const halfEdges = edgeRefs[edgeId]!.halfEdges;
      if (halfEdges.length === 1) {
        boundaryEdgeList.push(edgeId);
      } else if (halfEdges.length === 2) {
        const h1 = halfEdges[0]!;
        const h2 = halfEdges[1]!;
        if (from[h1] === to[h2] && to[h1] === from[h2]) {
          twin[h1] = h2;
          twin[h2] = h1;
        } else {
          inconsistentWindingEdges += 1;
        }
      } else if (halfEdges.length > 2) {
        nonManifoldEdges += 1;
      }
    }

    const boundaryEdgeIds = Uint32Array.from(boundaryEdgeList);
    const boundaryVertex = new Uint8Array(vertexCount);
    const edgeA = new Uint32Array(edgeRefs.length);
    const edgeB = new Uint32Array(edgeRefs.length);
    for (let edgeId = 0; edgeId < edgeRefs.length; edgeId++) {
      edgeA[edgeId] = edgeRefs[edgeId]!.a;
      edgeB[edgeId] = edgeRefs[edgeId]!.b;
    }
    for (const edgeId of boundaryEdgeList) {
      boundaryVertex[edgeA[edgeId]!] = 1;
      boundaryVertex[edgeB[edgeId]!] = 1;
    }

    // Face-connected components. Sharing an edge joins two faces, even if the
    // winding is inconsistent; validity is reported separately.
    const faceUf = new UnionFind(faceCount);
    for (const ref of edgeRefs) {
      const first = Math.floor(ref.halfEdges[0]! / 3);
      for (let i = 1; i < ref.halfEdges.length; i++) faceUf.union(first, Math.floor(ref.halfEdges[i]! / 3));
    }
    const rootToComponent = new Map<number, number>();
    const faceComponent = new Uint32Array(faceCount);
    for (let face = 0; face < faceCount; face++) {
      const root = faceUf.find(face);
      let component = rootToComponent.get(root);
      if (component === undefined) {
        component = rootToComponent.size;
        rootToComponent.set(root, component);
      }
      faceComponent[face] = component;
    }
    const components = rootToComponent.size;

    let referencedVertexCount = 0;
    for (let v = 0; v < vertexCount; v++) referencedVertexCount += usedVertex[v]!;
    const isolatedVertices = vertexCount - referencedVertexCount;
    const edgeCount = edgeRefs.length;
    const eulerCharacteristic = referencedVertexCount - edgeCount + faceCount;

    // Boundary loops: connected components of boundary edges. A manifold
    // boundary must give degree 2 at every boundary vertex.
    const boundaryUf = new UnionFind(vertexCount);
    const boundaryDegree = new Uint32Array(vertexCount);
    for (const edgeId of boundaryEdgeList) {
      const a = edgeA[edgeId]!;
      const b = edgeB[edgeId]!;
      if (a === b) {
        boundaryDegree[a] = boundaryDegree[a]! + 2;
      } else {
        boundaryDegree[a] = boundaryDegree[a]! + 1;
        boundaryDegree[b] = boundaryDegree[b]! + 1;
        boundaryUf.union(a, b);
      }
    }
    const boundaryRoots = new Set<number>();
    let boundaryDegreeInvalid = false;
    for (let v = 0; v < vertexCount; v++) {
      if (!boundaryVertex[v]) continue;
      if (boundaryDegree[v] !== 2) boundaryDegreeInvalid = true;
      boundaryRoots.add(boundaryUf.find(v));
    }
    const boundaryLoops = boundaryRoots.size;
    const boundaryGraphValid = !boundaryDegreeInvalid && (boundaryEdgeIds.length === 0 || boundaryLoops > 0);

    // Non-manifold vertices: the link of a manifold vertex is one path/cycle;
    // a bow-tie gives two link components and repeated fans give link degree > 2.
    const incidentFaces: number[][] = Array.from({ length: vertexCount }, () => []);
    for (let face = 0; face < faceCount; face++) {
      const a = indices[face * 3]!;
      const b = indices[face * 3 + 1]!;
      const c = indices[face * 3 + 2]!;
      if (a === b || b === c || a === c) continue;
      incidentFaces[a]!.push(face);
      incidentFaces[b]!.push(face);
      incidentFaces[c]!.push(face);
    }
    let nonManifoldVertices = 0;
    for (let v = 0; v < vertexCount; v++) {
      const faces = incidentFaces[v]!;
      if (faces.length === 0) continue;
      const link = new Map<number, Set<number>>();
      const addLinkEdge = (u: number, w: number): void => {
        if (!link.has(u)) link.set(u, new Set());
        if (!link.has(w)) link.set(w, new Set());
        link.get(u)!.add(w);
        link.get(w)!.add(u);
      };
      for (const face of faces) {
        const a = indices[face * 3]!;
        const b = indices[face * 3 + 1]!;
        const c = indices[face * 3 + 2]!;
        if (a === v) addLinkEdge(b, c);
        else if (b === v) addLinkEdge(a, c);
        else if (c === v) addLinkEdge(a, b);
      }
      let linkComponents = 0;
      const seen = new Set<number>();
      for (const start of link.keys()) {
        if (seen.has(start)) continue;
        linkComponents += 1;
        const stack = [start];
        seen.add(start);
        while (stack.length > 0) {
          const current = stack.pop()!;
          for (const neighbor of link.get(current) ?? []) {
            if (!seen.has(neighbor)) {
              seen.add(neighbor);
              stack.push(neighbor);
            }
          }
        }
      }
      let overfullLink = false;
      for (const neighbors of link.values()) {
        if (neighbors.size > 2) {
          overfullLink = true;
          break;
        }
      }
      if (linkComponents !== 1 || overfullLink) nonManifoldVertices += 1;
    }

    const manifold = nonManifoldEdges === 0 && inconsistentWindingEdges === 0 && nonManifoldVertices === 0
      && degenerateFaces === 0 && boundaryGraphValid;
    let genus: number | null = null;
    if (manifold && faceCount > 0) {
      const numerator = 2 * components - eulerCharacteristic - boundaryLoops;
      if (numerator >= 0 && Math.abs(numerator - Math.round(numerator / 2) * 2) < 1e-9) genus = numerator / 2;
    }
    const closed = boundaryEdgeIds.length === 0;

    this.vertexCount = vertexCount;
    this.faceCount = faceCount;
    this.halfEdgeCount = halfEdgeCount;
    this.edgeCount = edgeCount;
    this.from = from;
    this.to = to;
    this.twin = twin;
    this.edgeOfHalfEdge = edgeOfHalfEdge;
    this.edgeA = edgeA;
    this.edgeB = edgeB;
    this.boundaryEdgeIds = boundaryEdgeIds;
    this.boundaryVertex = boundaryVertex;
    this.faceComponent = faceComponent;
    this.components = components;
    this.summary = {
      vertexCount,
      referencedVertexCount,
      isolatedVertices,
      faceCount,
      edgeCount,
      halfEdgeCount,
      boundaryEdges: boundaryEdgeIds.length,
      nonManifoldEdges,
      inconsistentWindingEdges,
      degenerateFaces,
      nonManifoldVertices,
      boundaryLoops,
      boundaryGraphValid,
      components,
      eulerCharacteristic,
      genus,
      closed,
      manifold,
    };
  }
}

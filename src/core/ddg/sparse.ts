/**
 * Minimal deterministic CSR sparse matrices for DDG diagnostics and (later)
 * sparse solves. P0 only uses assembly/matrix-vector products.
 */

export interface SparseMatrix {
  rows: number;
  cols: number;
  rowPtr: Uint32Array;
  colIndex: Uint32Array;
  values: Float64Array;
}

export class SparseMatrixBuilder {
  private readonly rowMaps: Map<number, number>[];
  private readonly cols: number;

  constructor(rows: number, cols: number) {
    if (!Number.isInteger(rows) || rows < 0 || !Number.isInteger(cols) || cols < 0) {
      throw new Error('Sparse matrix dimensions must be non-negative integers');
    }
    this.rowMaps = Array.from({ length: rows }, () => new Map<number, number>());
    this.cols = cols;
  }

  add(row: number, col: number, value: number): void {
    if (row < 0 || row >= this.rowMaps.length || col < 0 || col >= this.cols) throw new Error('Sparse matrix entry is out of range');
    if (!Number.isFinite(value)) throw new Error('Sparse matrix entry must be finite');
    const map = this.rowMaps[row]!;
    map.set(col, (map.get(col) ?? 0) + value);
  }

  build(): SparseMatrix {
    const rows = this.rowMaps.length;
    const rowPtr = new Uint32Array(rows + 1);
    const colList: number[] = [];
    const valueList: number[] = [];
    for (let row = 0; row < rows; row++) {
      const entries = [...this.rowMaps[row]!.entries()]
        .filter(([, value]) => Math.abs(value) > 1e-18)
        .sort((a, b) => a[0] - b[0]);
      rowPtr[row] = colList.length;
      for (const [col, value] of entries) {
        colList.push(col);
        valueList.push(value);
      }
    }
    rowPtr[rows] = colList.length;
    return {
      rows,
      cols: this.cols,
      rowPtr,
      colIndex: Uint32Array.from(colList),
      values: Float64Array.from(valueList),
    };
  }
}

export function sparseMatVec(matrix: SparseMatrix, x: ArrayLike<number>): Float64Array {
  if (x.length !== matrix.cols) throw new Error(`Sparse matrix-vector dimension mismatch: ${matrix.cols} columns, ${x.length} values`);
  const result = new Float64Array(matrix.rows);
  for (let row = 0; row < matrix.rows; row++) {
    let sum = 0;
    for (let k = matrix.rowPtr[row]!; k < matrix.rowPtr[row + 1]!; k++) sum += matrix.values[k]! * x[matrix.colIndex[k]!]!;
    result[row] = sum;
  }
  return result;
}

export function sparseRowSumMaxAbs(matrix: SparseMatrix): number {
  let max = 0;
  for (let row = 0; row < matrix.rows; row++) {
    let sum = 0;
    for (let k = matrix.rowPtr[row]!; k < matrix.rowPtr[row + 1]!; k++) sum += matrix.values[k]!;
    max = Math.max(max, Math.abs(sum));
  }
  return max;
}

export function sparseNonZeroCount(matrix: SparseMatrix): number {
  return matrix.values.length;
}

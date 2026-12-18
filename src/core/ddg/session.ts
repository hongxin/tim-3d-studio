/** Plain-data result types for the read-only DDG session report. */

import type { Unit } from '../document.js';
import type { MeshAnalysisSummary } from './analyze.js';
import type { DdgSeamReport } from './seam.js';
import type { DdgBoundaryToSurfaceReport } from './boundary-surface.js';
import type { DdgContainmentReport } from './containment.js';

export interface DdgLintFindingView {
  severity: 'warn' | 'info';
  code: string;
  part: string;
  message: string;
}

export interface DdgContactView {
  a: string;
  b: string;
  kind: string;
  minDistance: number;
}

export interface DdgLintView {
  clean: boolean;
  text: string;
  critique: string | null;
  findings: DdgLintFindingView[];
  contacts: DdgContactView[];
}

export interface DdgPartError {
  source: 'sculta' | 'nurbs' | 'subdivision';
  name: string;
  stage: 'sculta-runtime' | 'sculta-lint' | 'sculta-extract' | 'sculta-analyze' | 'nurbs-analyze' | 'subdivision-analyze';
  message: string;
}

export interface DdgSessionReport {
  title: string;
  revision: number;
  unit: Unit;
  parts: MeshAnalysisSummary[];
  /** Sculta inter-part contact diagnostics; null when the Sculta layer is absent or filtered out. */
  lint: DdgLintView | null;
  seam: DdgSeamReport;
  boundaryToSurface: DdgBoundaryToSurfaceReport;
  /** Present only when the caller requests the optional solid-containment sample report. */
  containment: DdgContainmentReport | null;
  errors: DdgPartError[];
  warnings: string[];
}

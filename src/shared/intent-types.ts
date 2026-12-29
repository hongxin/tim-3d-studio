/**
 * Versioned design-intent vocabulary shared by the core, tools and client.
 *
 * The geometry kernels and Sculta programs answer "what shape is this?".
 * Design features and intents answer the separate question "which named part
 * of the brief is this shape required to honour, and who approved changing
 * it?"  This first slice is intentionally small: surface iso-lines and exact
 * surface probes, plus explicit typed requirements.
 */

import type { HistoryActor, Unit } from './document-types.js';

export type DesignFeatureKind = 'surface-isoline';

/**
 * A feature runs along `axis`. `at` fixes the other normalized parameter;
 * `from` and `to` are the ordered ends along the feature (they may decrease).
 * Parameters are normalized to [0, 1] over the exact NURBS domain, not to
 * control-net indices, so control edits and knot insertion do not rename the
 * design feature.
 */
export interface DesignFeature {
  id: string;
  name: string;
  kind: DesignFeatureKind;
  /** Stable semantic-part reference; survives surface renames. */
  surfaceId: string;
  axis: 'u' | 'v';
  at: number;
  from: number;
  to: number;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProbeCoordinate = 'x' | 'y' | 'z';

export interface SurfaceMinRadiusProbe {
  kind: 'surface-min-radius';
  surfaceId: string;
}

export interface FeatureProfileProbe {
  kind: 'feature-profile';
  featureId: string;
  coordinate: ProbeCoordinate;
  samples: number;
}

export type DesignProbe = SurfaceMinRadiusProbe | FeatureProfileProbe;

export type ProfileMetric =
  | 'min'
  | 'max'
  | 'start'
  | 'end'
  | 'rise'
  | 'localMaxima'
  | 'localMinima'
  | 'centerDrop';

export type DesignRequirementMetric = 'minRadius' | ProfileMetric;

/**
 * A requirement is deliberately a range, not a single target. Either bound
 * may be present. A requirement with both is satisfied by the closed range.
 */
export interface DesignRequirement {
  metric: DesignRequirementMetric;
  atMost?: number;
  atLeast?: number;
}

export type IntentKind = 'hard' | 'soft';
export type IntentStatus = 'active' | 'retired';

export interface IntentApproval {
  actor: HistoryActor;
  at: string;
  note: string;
}

export interface DesignIntent {
  id: string;
  title: string;
  statement?: string;
  kind: IntentKind;
  status: IntentStatus;
  probe: DesignProbe;
  requirement: DesignRequirement;
  rationale?: string;
  /** Set by an explicit revision; geometry edits never populate this. */
  approval?: IntentApproval;
  createdAt: string;
  updatedAt: string;
}

export type IntentEvaluationStatus = 'pass' | 'fail' | 'error';

export interface IntentEvaluation {
  intentId: string;
  title: string;
  kind: IntentKind;
  status: IntentStatus;
  metric: DesignRequirementMetric;
  value: number | null;
  requirement: DesignRequirement;
  evaluation: IntentEvaluationStatus;
  /** Null when the probe could not be evaluated. */
  satisfied: boolean | null;
  featureId?: string;
  featureName?: string;
  surfaceId?: string;
  surfaceName?: string;
  message?: string;
}

export interface DesignReport {
  revision: number;
  unit: Unit;
  active: number;
  passed: number;
  failedHard: number;
  failedSoft: number;
  errors: number;
  evaluations: IntentEvaluation[];
}

export interface DesignInspection {
  features: DesignFeature[];
  intents: DesignIntent[];
  report: DesignReport;
}

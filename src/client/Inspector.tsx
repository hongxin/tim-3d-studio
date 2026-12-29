/** The right-hand workbench inspector: objects, exact NURBS controls and history. */

import React, { useEffect, useMemo, useState } from 'react';
import type { HistoryEntry, Material, SolidPartView, StudioSnapshot, SubdivisionView, SurfaceView } from '../shared/contract.js';
import type { DesignRequirement } from '../shared/intent-types.js';
import type { Vec3 } from '../core/math.js';
import { Icon } from './Icon.js';
import { fmt, fmtCompact, fmtSci, type TFunction } from './format.js';
import { CURVATURE_CSS_GRADIENT } from './curvature.js';

export type InspectorTab = 'objects' | 'surface' | 'design' | 'history';

export interface InspectorCallbacks {
  onSelectPart(partId: string): void;
  onSelectPoint(partId: string, i: number, j: number): void;
  onSetVisibility(partId: string, visible: boolean): Promise<void> | void;
  onDeleteSurface(partId: string): Promise<void> | void;
  onDeleteSubd(partId: string): Promise<void> | void;
  onSetSubdDisplayLevel(partId: string, level: number): Promise<void> | void;
  onSetSubdLimitPreview(partId: string, limitPreview: boolean): Promise<void> | void;
  onSubdivideSubdCage(partId: string): Promise<void> | void;
  onSetMaterial(
    partId: string,
    patch: { color?: string; metallic?: number; roughness?: number; opacity?: number },
  ): Promise<void> | void;
  onSetPoint(partId: string, i: number, j: number, point: Vec3): Promise<void> | void;
  onSetWeight(partId: string, i: number, j: number, weight: number): Promise<void> | void;
  onBake(partId: string, thickness?: number): Promise<void> | void;
  onSetSolidGroup(part: string, group: string): Promise<boolean>;
  onRenameGroup(from: string, to: string): Promise<boolean>;
  onSetGroupPivot(group: string, pivot: string | Vec3): Promise<boolean>;
  onMoveInstances(from: string, to: string): Promise<boolean>;
  onTranslateGroup(group: string, by: Vec3): Promise<boolean>;
  onRotateGroup(group: string, rotateDeg: Vec3): Promise<boolean>;
  onScaleGroup(group: string, scale: Vec3): Promise<boolean>;
}

interface InspectorProps extends InspectorCallbacks {
  snapshot: StudioSnapshot;
  selectedPartId: string | null;
  selectedPoint: { i: number; j: number } | null;
  tab: InspectorTab;
  t: TFunction;
  onTabChange(tab: InspectorTab): void;
  onClose(): void;
}

function generatorLabel(t: TFunction, generator: string): string {
  const key = `gen.${generator}`;
  const label = t(key);
  return label === key ? generator : label;
}

function surfacePartId(surface: SurfaceView): string {
  return `nurbs:${surface.id}`;
}

function solidPartId(solid: SolidPartView): string {
  return `sculta:${solid.name}`;
}

function subdivisionPartId(subd: SubdivisionView): string {
  return `subdivision:${subd.id}`;
}

function groupForNode(snapshot: StudioSnapshot, name: string): string {
  return snapshot.assembly?.meshNodes.find((node) => node.name === name)?.groupPath ?? '';
}

function groupHasInstanceNodes(snapshot: StudioSnapshot, groupPath: string): boolean {
  const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
  return (snapshot.assembly?.meshNodes ?? []).some((node) => {
    const path = node.groupPath;
    return (
      path !== undefined
      && (path === groupPath || path.startsWith(`${groupPath}/`))
      && !baseNames.has(node.name)
    );
  });
}

function groupHasDirectInstanceNodes(snapshot: StudioSnapshot, groupPath: string): boolean {
  const baseNames = new Set(snapshot.solids.map((solid) => solid.name));
  return (snapshot.assembly?.meshNodes ?? []).some(
    (node) => node.groupPath === groupPath && !baseNames.has(node.name),
  );
}

type GroupPivotMode = 'origin' | 'center' | 'base' | 'custom';

function groupOriginIsZero(origin: Vec3 | undefined): boolean {
  return !origin || origin.every((value) => Math.abs(value) < 1e-9);
}

function groupOriginValues(origin: Vec3 | undefined): [string, string, string] {
  return [0, 1, 2].map((axis) => fmt(origin?.[axis] ?? 0, 4)) as [string, string, string];
}

function schemeLabel(subd: SubdivisionView): string {
  return subd.scheme === 'catmull-clark' ? 'Catmull–Clark' : 'Loop';
}

function BBoxValue({ size }: { size: [number, number, number] }) {
  return <span className="tim3d-mono">{fmt(size[0], 2)} × {fmt(size[1], 2)} × {fmt(size[2], 2)}</span>;
}

function TabButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className="tim3d-insp-tab"
      data-active={active ? 'true' : 'false'}
      onClick={onClick}
    >
      <span>{label}</span>
      {count !== undefined ? <span className="tim3d-count">{count}</span> : null}
    </button>
  );
}

function HistoryPanel({ history, t }: { history: HistoryEntry[]; t: TFunction }) {
  if (history.length === 0) {
    return (
      <div className="tim3d-panel-empty">
        <span className="tim3d-panel-empty-icon"><Icon name="history" size={20} /></span>
        <p>{t('history.empty')}</p>
      </div>
    );
  }
  const rows = [...history].reverse();
  return (
    <ol className="tim3d-history">
      {rows.map((entry) => {
        const actorKey = `history.actor.${entry.actor}`;
        const actorLabel = t(actorKey);
        return (
          <li key={entry.id} className="tim3d-history-row" data-actor={entry.actor}>
            <span className="tim3d-history-dot" aria-hidden="true" />
            <div className="tim3d-history-main">
              <div className="tim3d-history-label">{entry.label}</div>
              <div className="tim3d-history-meta">
                <span>{actorLabel === actorKey ? entry.actor : actorLabel}</span>
                <span className="tim3d-history-meta-sep">·</span>
                <span>rev {entry.rev}</span>
                <span className="tim3d-history-meta-sep">·</span>
                <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const DESIGN_COUNT_METRICS = new Set(['localMaxima', 'localMinima']);

function designNumber(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined) return '∞';
  if (!Number.isFinite(value)) return '∞';
  return fmt(value, digits);
}

function designRequirementText(requirement: DesignRequirement, unit: string): string {
  const suffix = DESIGN_COUNT_METRICS.has(requirement.metric) ? '' : ` ${unit}`;
  if (requirement.atLeast !== undefined && requirement.atMost !== undefined) {
    return `${requirement.metric} ∈ [${designNumber(requirement.atLeast)}${suffix}, ${designNumber(requirement.atMost)}${suffix}]`;
  }
  if (requirement.atLeast !== undefined) return `${requirement.metric} ≥ ${designNumber(requirement.atLeast)}${suffix}`;
  return `${requirement.metric} ≤ ${designNumber(requirement.atMost)}${suffix}`;
}

function designTime(iso: string): string {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString() : iso;
}

function DesignPanel({ snapshot, t }: { snapshot: StudioSnapshot; t: TFunction }) {
  const design = snapshot.design;
  if (design.features.length === 0 && design.intents.length === 0) {
    return (
      <div className="tim3d-panel-empty">
        <span className="tim3d-panel-empty-icon"><Icon name="intent" size={20} /></span>
        <p className="tim3d-panel-empty-title">{t('design.emptyTitle')}</p>
        <p className="tim3d-hint-line">{t('design.emptyBody')}</p>
      </div>
    );
  }
  const surfaceName = (id: string): string => snapshot.surfaces.find((surface) => surface.id === id)?.name ?? id;
  const featureName = (id: string): string => design.features.find((feature) => feature.id === id)?.name ?? id;
  const evaluations = new Map(design.report.evaluations.map((evaluation) => [evaluation.intentId, evaluation]));
  const violations = design.report.evaluations.filter((evaluation) => evaluation.evaluation === 'fail').length;
  const probeErrors = design.report.evaluations.filter((evaluation) => evaluation.evaluation === 'error').length;
  return (
    <div>
      <section className="tim3d-insp-section">
        <div className="tim3d-section-head">
          <h3>{t('design.title')}</h3>
          <span className="tim3d-section-note">{t('design.summary', { active: design.report.active, total: design.intents.length })}</span>
        </div>
        <p className="tim3d-hint-line">{t('design.hint')}</p>
        <p className="tim3d-design-report">
          {t('design.reportSummary', {
            passed: design.report.passed,
            violations,
            errors: probeErrors,
          })}
        </p>
        <p className="tim3d-design-scope">{t('design.scope')}</p>
      </section>
      {design.features.length > 0 ? (
        <section className="tim3d-insp-section">
          <h3>{t('design.features')} · {design.features.length}</h3>
          <ul className="tim3d-design-list">
            {design.features.map((feature) => (
              <li key={feature.id} className="tim3d-design-item">
                <div className="tim3d-design-title-row">
                  <span className="tim3d-design-name">{feature.name}</span>
                  <span className="tim3d-design-id">{feature.id}</span>
                </div>
                <div className="tim3d-design-meta">
                  {t('design.featureLine', {
                    axis: feature.axis.toUpperCase(),
                    fixed: feature.axis === 'u' ? 'V' : 'U',
                    at: designNumber(feature.at, 4),
                    from: designNumber(feature.from, 4),
                    to: designNumber(feature.to, 4),
                    surface: surfaceName(feature.surfaceId),
                  })}
                </div>
                {feature.description ? <div className="tim3d-design-text">{feature.description}</div> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {design.intents.length > 0 ? (
        <section className="tim3d-insp-section">
          <h3>{t('design.intents')} · {design.intents.length}</h3>
          <ul className="tim3d-design-list">
            {design.intents.map((intent) => {
              const evaluation = evaluations.get(intent.id);
              const active = intent.status === 'active';
              const result = evaluation?.evaluation ?? (active ? 'error' : null);
              const tone = result === 'pass' ? 'success' : result ? 'danger' : undefined;
              const resultText = !active
                ? t('design.status.retired')
                : result === 'pass'
                  ? t('design.result.pass')
                  : result === 'fail'
                    ? t('design.result.fail')
                    : t('design.result.error');
              const target = evaluation?.featureName
                ? t('design.targetFeature', { name: evaluation.featureName })
                : evaluation?.surfaceName
                  ? t('design.targetSurface', { name: evaluation.surfaceName })
                  : intent.probe.kind === 'feature-profile'
                    ? t('design.targetFeature', { name: featureName(intent.probe.featureId) })
                    : t('design.targetSurface', { name: surfaceName(intent.probe.surfaceId) });
              const noUnit = DESIGN_COUNT_METRICS.has(intent.requirement.metric);
              return (
                <li key={intent.id} className="tim3d-design-item" data-tone={tone ?? undefined}>
                  <div className="tim3d-design-title-row">
                    <span className="tim3d-design-name">{intent.title}</span>
                    <span className="tim3d-design-badges">
                      <span className="tim3d-badge">{t(`design.kind.${intent.kind}`)}</span>
                      {resultText ? <span className="tim3d-badge" data-tone={tone}>{resultText}</span> : null}
                    </span>
                  </div>
                  <div className="tim3d-design-meta">{target}</div>
                  <dl className="tim3d-kv tim3d-design-kv">
                    <dt>{t('design.required')}</dt>
                    <dd className="tim3d-mono">{designRequirementText(intent.requirement, snapshot.unit)}</dd>
                    {active && evaluation ? (
                      <>
                        <dt>{t('design.current')}</dt>
                        <dd className="tim3d-mono">
                          {evaluation.evaluation === 'error'
                            ? evaluation.message ?? t('design.result.error')
                            : `${designNumber(evaluation.value, noUnit ? 0 : 3)}${noUnit ? '' : ` ${snapshot.unit}`}`}
                        </dd>
                      </>
                    ) : null}
                  </dl>
                  {intent.statement ? <div className="tim3d-design-text">{intent.statement}</div> : null}
                  {intent.rationale ? (
                    <div className="tim3d-design-rationale">
                      <span>{t('design.rationale')}</span> {intent.rationale}
                    </div>
                  ) : null}
                  {intent.approval ? (
                    <div className="tim3d-design-approval">
                      <span>{t('design.approval')}</span>
                      {t(`history.actor.${intent.approval.actor}`)} · {designTime(intent.approval.at)} — {intent.approval.note}
                    </div>
                  ) : null}
                  <div className="tim3d-design-id">{intent.id}</div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SolidGroupField({
  solidName,
  groups,
  currentGroup,
  t,
  onSetSolidGroup,
}: {
  solidName: string;
  groups: string[];
  currentGroup: string;
  t: TFunction;
  onSetSolidGroup: InspectorCallbacks['onSetSolidGroup'];
}) {
  const [groupValue, setGroupValue] = useState(currentGroup);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroup, setNewGroup] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setGroupValue(currentGroup);
    setShowNewGroup(false);
    setNewGroup('');
  }, [solidName, currentGroup]);

  const assign = async (next: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const ok = await onSetSolidGroup(solidName, next);
      setGroupValue(ok ? next : currentGroup);
      return ok;
    } finally {
      setBusy(false);
    }
  };

  const options = currentGroup && !groups.includes(currentGroup) ? [currentGroup, ...groups] : groups;
  return (
    <section className="tim3d-insp-section">
      <div className="tim3d-section-head">
        <h3>{t('objects.groupMembership')}</h3>
      </div>
      <label className="tim3d-group-field">
        <span>{t('objects.groupSelectLabel')}</span>
        <select
          value={groupValue}
          disabled={busy}
          onChange={(event) => {
            void assign(event.currentTarget.value);
          }}
        >
          <option value="">{t('objects.groupRoot')}</option>
          {options.map((path) => (
            <option key={path} value={path}>{path}</option>
          ))}
        </select>
      </label>
      {!showNewGroup ? (
        <button
          type="button"
          className="tim3d-btn tim3d-btn-outline tim3d-group-new"
          disabled={busy}
          onClick={() => setShowNewGroup(true)}
        >
          {t('objects.groupNew')}
        </button>
      ) : (
        <form
          className="tim3d-group-inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            const target = newGroup.trim();
            if (!target) return;
            void (async () => {
              const ok = await assign(target);
              if (ok) {
                setShowNewGroup(false);
                setNewGroup('');
              }
            })();
          }}
        >
          <input
            type="text"
            value={newGroup}
            placeholder={t('objects.groupNewPlaceholder')}
            aria-label={t('objects.groupNewPlaceholder')}
            disabled={busy}
            autoFocus
            onChange={(event) => setNewGroup(event.currentTarget.value)}
          />
          <button type="submit" className="tim3d-btn tim3d-btn-primary" disabled={busy || !newGroup.trim()}>
            {t('objects.groupApply')}
          </button>
          <button
            type="button"
            className="tim3d-btn"
            disabled={busy}
            onClick={() => {
              setShowNewGroup(false);
              setNewGroup('');
            }}
          >
            {t('objects.groupCancel')}
          </button>
        </form>
      )}
      <p className="tim3d-hint-line">{t('objects.groupHint')}</p>
    </section>
  );
}

function SolidDetail({
  solid,
  t,
  unit,
  groups,
  currentGroup,
  onSetSolidGroup,
}: {
  solid: SolidPartView;
  t: TFunction;
  unit: string;
  groups: string[];
  currentGroup: string;
  onSetSolidGroup: InspectorCallbacks['onSetSolidGroup'];
}) {
  return (
    <>
      <section className="tim3d-insp-section">
        <div className="tim3d-section-head">
          <h3>{solid.name}</h3>
          <span className="tim3d-badge" data-tone={solid.watertight ? 'success' : 'danger'}>
            {solid.watertight ? t('objects.watertight') : t('objects.open')}
          </span>
        </div>
        <dl className="tim3d-kv">
          <dt>{t('objects.triangles')}</dt>
          <dd className="tim3d-mono">{solid.tris.toLocaleString()}</dd>
          <dt>{t('objects.volume')}</dt>
          <dd className="tim3d-mono">{fmt(solid.volume, 1)} {unit}³</dd>
          <dt>{t('surface.area')}</dt>
          <dd className="tim3d-mono">{fmt(solid.surfaceArea, 1)} {unit}²</dd>
          <dt>{t('surface.bbox')}</dt>
          <dd><BBoxValue size={solid.size} /></dd>
          <dt>NM / B</dt>
          <dd className="tim3d-mono">{solid.nonManifoldEdges} / {solid.boundaryEdges}</dd>
        </dl>
      </section>
      <SolidGroupField
        solidName={solid.name}
        groups={groups}
        currentGroup={currentGroup}
        t={t}
        onSetSolidGroup={onSetSolidGroup}
      />
    </>
  );
}

function ObjectsPanel({
  snapshot,
  selectedPartId,
  t,
  onSelectPart,
  onSetVisibility,
  onSetMaterial,
  onDeleteSubd,
  onSetSubdDisplayLevel,
  onSetSubdLimitPreview,
  onSubdivideSubdCage,
  onSetSolidGroup,
  onRenameGroup,
  onSetGroupPivot,
  onMoveInstances,
  onTranslateGroup,
  onRotateGroup,
  onScaleGroup,
}: {
  snapshot: StudioSnapshot;
  selectedPartId: string | null;
  t: TFunction;
  onSelectPart(partId: string): void;
  onSetVisibility(partId: string, visible: boolean): Promise<void> | void;
  onSetMaterial: InspectorCallbacks['onSetMaterial'];
  onDeleteSubd: InspectorCallbacks['onDeleteSubd'];
  onSetSubdDisplayLevel: InspectorCallbacks['onSetSubdDisplayLevel'];
  onSetSubdLimitPreview: InspectorCallbacks['onSetSubdLimitPreview'];
  onSubdivideSubdCage: InspectorCallbacks['onSubdivideSubdCage'];
  onSetSolidGroup: InspectorCallbacks['onSetSolidGroup'];
  onRenameGroup: InspectorCallbacks['onRenameGroup'];
  onSetGroupPivot: InspectorCallbacks['onSetGroupPivot'];
  onMoveInstances: InspectorCallbacks['onMoveInstances'];
  onTranslateGroup: InspectorCallbacks['onTranslateGroup'];
  onRotateGroup: InspectorCallbacks['onRotateGroup'];
  onScaleGroup: InspectorCallbacks['onScaleGroup'];
}) {
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [pivotGroup, setPivotGroup] = useState<string | null>(null);
  const [pivotMode, setPivotMode] = useState<GroupPivotMode>('origin');
  const [pivotPoint, setPivotPoint] = useState<[string, string, string]>(['0', '0', '0']);
  const [pivotSaving, setPivotSaving] = useState(false);
  const [instancesGroup, setInstancesGroup] = useState<string | null>(null);
  const [instancesTarget, setInstancesTarget] = useState('');
  const [instancesSaving, setInstancesSaving] = useState(false);
  const [translateGroup, setTranslateGroup] = useState<string | null>(null);
  const [translateDraft, setTranslateDraft] = useState<[string, string, string]>(['', '', '']);
  const [translateSaving, setTranslateSaving] = useState(false);
  const [rotateGroup, setRotateGroup] = useState<string | null>(null);
  const [rotateDraft, setRotateDraft] = useState<[string, string, string]>(['', '', '']);
  const [rotateSaving, setRotateSaving] = useState(false);
  const [scaleGroup, setScaleGroup] = useState<string | null>(null);
  const [scaleDraft, setScaleDraft] = useState<[string, string, string]>(['1', '1', '1']);
  const [scaleSaving, setScaleSaving] = useState(false);
  const selectedSolid = snapshot.solids.find((s) => solidPartId(s) === selectedPartId);
  const selectedSubd = snapshot.subdivisions.find((s) => subdivisionPartId(s) === selectedPartId);
  const hasAny = snapshot.surfaces.length > 0 || snapshot.subdivisions.length > 0 || snapshot.solids.length > 0;
  const assembly = snapshot.assembly;
  const baseSolidNames = new Set(snapshot.solids.map((solid) => solid.name));
  const groupOptions = [...new Set((assembly?.groups ?? []).map((group) => group.path))]
    .sort((left, right) => left.localeCompare(right));
  const selectedCurrentGroup = selectedSolid ? groupForNode(snapshot, selectedSolid.name) : '';
  const assemblyInstanceCount = assembly
    ? assembly.sharedMeshes.reduce(
        (sum, share) => sum + Math.max(0, share.nodes.length - share.nodes.filter((name) => baseSolidNames.has(name)).length),
        0,
      )
    : 0;
  const hasAssembly = assembly !== null && (assembly.groups.length > 0 || assembly.sharedMeshes.length > 0);
  const pivotPointNumbers = pivotPoint.map((value) => Number(value)) as [number, number, number];
  const customPivotValid = pivotPointNumbers.every((value) => Number.isFinite(value));
  const translateNumbers = translateDraft.map((value) => Number(value)) as [number, number, number];
  const translateValid =
    translateNumbers.every((value) => Number.isFinite(value))
    && translateNumbers.some((value) => value !== 0);
  const rotateNumbers = rotateDraft.map((value) => Number(value)) as [number, number, number];
  const rotateValid =
    rotateNumbers.every((value) => Number.isFinite(value))
    && rotateNumbers.some((value) => value !== 0);
  const scaleNumbers = scaleDraft.map((value) => Number(value)) as [number, number, number];
  const scaleValid =
    scaleNumbers.every((value) => Number.isFinite(value) && value > 0)
    && scaleNumbers.some((value) => Math.abs(value - 1) >= 1e-9);
  const openGroupPivot = (group: { path: string; origin?: Vec3 }): void => {
    setRenamingGroup(null);
    setInstancesGroup(null);
    setTranslateGroup(null);
    setRotateGroup(null);
    setScaleGroup(null);
    setPivotGroup(group.path);
    if (groupOriginIsZero(group.origin)) {
      setPivotMode('origin');
      setPivotPoint(['0', '0', '0']);
    } else {
      setPivotMode('custom');
      setPivotPoint(groupOriginValues(group.origin));
    }
  };
  const submitGroupPivot = async (event: React.FormEvent<HTMLFormElement>, group: string): Promise<void> => {
    event.preventDefault();
    if (pivotSaving || (pivotMode === 'custom' && !customPivotValid)) return;
    const pivot: string | Vec3 = pivotMode === 'custom' ? pivotPointNumbers : pivotMode;
    setPivotSaving(true);
    try {
      const ok = await onSetGroupPivot(group, pivot);
      if (ok) setPivotGroup(null);
    } finally {
      setPivotSaving(false);
    }
  };
  const submitGroupRename = async (event: React.FormEvent<HTMLFormElement>, source: string): Promise<void> => {
    event.preventDefault();
    const target = groupDraft.trim();
    if (!target || target === source || renaming) return;
    setRenaming(true);
    try {
      const ok = await onRenameGroup(source, target);
      if (ok) {
        setRenamingGroup(null);
        setGroupDraft('');
      }
    } finally {
      setRenaming(false);
    }
  };
  const openGroupInstances = (groupPath: string): void => {
    setRenamingGroup(null);
    setPivotGroup(null);
    setTranslateGroup(null);
    setRotateGroup(null);
    setScaleGroup(null);
    setInstancesGroup(groupPath);
    setInstancesTarget(groupPath);
  };
  const openGroupTranslate = (groupPath: string): void => {
    setRenamingGroup(null);
    setPivotGroup(null);
    setInstancesGroup(null);
    setRotateGroup(null);
    setScaleGroup(null);
    setTranslateDraft(['', '', '']);
    setTranslateGroup(groupPath);
  };
  const openGroupRotate = (groupPath: string): void => {
    setRenamingGroup(null);
    setPivotGroup(null);
    setInstancesGroup(null);
    setTranslateGroup(null);
    setScaleGroup(null);
    setRotateDraft(['', '', '']);
    setRotateGroup(groupPath);
  };
  const openGroupScale = (groupPath: string): void => {
    setRenamingGroup(null);
    setPivotGroup(null);
    setInstancesGroup(null);
    setTranslateGroup(null);
    setRotateGroup(null);
    setScaleDraft(['1', '1', '1']);
    setScaleGroup(groupPath);
  };
  const submitGroupTranslation = async (
    event: React.FormEvent<HTMLFormElement>,
    source: string,
  ): Promise<void> => {
    event.preventDefault();
    if (translateSaving || !translateValid) return;
    setTranslateSaving(true);
    try {
      const ok = await onTranslateGroup(source, translateNumbers);
      if (ok) setTranslateGroup(null);
    } finally {
      setTranslateSaving(false);
    }
  };
  const submitGroupRotation = async (
    event: React.FormEvent<HTMLFormElement>,
    source: string,
  ): Promise<void> => {
    event.preventDefault();
    if (rotateSaving || !rotateValid) return;
    setRotateSaving(true);
    try {
      const ok = await onRotateGroup(source, rotateNumbers);
      if (ok) setRotateGroup(null);
    } finally {
      setRotateSaving(false);
    }
  };
  const submitGroupScale = async (
    event: React.FormEvent<HTMLFormElement>,
    source: string,
  ): Promise<void> => {
    event.preventDefault();
    if (scaleSaving || !scaleValid) return;
    setScaleSaving(true);
    try {
      const ok = await onScaleGroup(source, scaleNumbers);
      if (ok) setScaleGroup(null);
    } finally {
      setScaleSaving(false);
    }
  };
  const submitGroupInstances = async (event: React.FormEvent<HTMLFormElement>, source: string): Promise<void> => {
    event.preventDefault();
    const target = instancesTarget.trim();
    if (instancesSaving || !target || target === source) return;
    setInstancesSaving(true);
    try {
      const ok = await onMoveInstances(source, target);
      if (ok) {
        setInstancesGroup(null);
        setInstancesTarget('');
      }
    } finally {
      setInstancesSaving(false);
    }
  };
  if (!hasAny) {
    return (
      <div className="tim3d-panel-empty">
        <span className="tim3d-panel-empty-icon"><Icon name="cube" size={20} /></span>
        <p>{t('objects.empty')}</p>
      </div>
    );
  }
  return (
    <div className="tim3d-objects">
      {hasAssembly && assembly ? (
        <section className="tim3d-insp-section">
          <header className="tim3d-section-head">
            <span className="tim3d-section-kicker"><Icon name="cage" size={13} /> {t('objects.assembly')}</span>
            <span className="tim3d-count">{assembly.groups.length}</span>
          </header>
          <p className="tim3d-hint-line">
            {t('objects.assemblyMeta', {
              groups: assembly.groups.length,
              nodes: assembly.meshNodeCount,
              instances: assemblyInstanceCount,
            })}
          </p>
          {assembly.groups.length > 0 ? (
            <div className="tim3d-object-list" role="list">
              {assembly.groups.map((group) => {
                const canRename = group.meshNodeCount > 0;
                const directInstances = groupHasDirectInstanceNodes(snapshot, group.path);
                if (pivotGroup === group.path) {
                  return (
                    <div
                      key={group.path}
                      className="tim3d-object-row tim3d-group-row"
                      role="listitem"
                      data-group={group.path}
                      data-editing="true"
                      data-pivot-editing="true"
                    >
                      <form
                        className="tim3d-group-pivot-form"
                        onSubmit={(event) => {
                          void submitGroupPivot(event, group.path);
                        }}
                      >
                        <span className="tim3d-group-pivot-target">{group.path}</span>
                        <select
                          value={pivotMode}
                          aria-label={t('objects.groupPivotModeAria', { group: group.path })}
                          disabled={pivotSaving}
                          onChange={(event) => setPivotMode(event.currentTarget.value as GroupPivotMode)}
                        >
                          <option value="origin">{t('objects.groupPivotOrigin')}</option>
                          <option value="center">{t('objects.groupPivotCenter')}</option>
                          <option value="base">{t('objects.groupPivotBase')}</option>
                          <option value="custom">{t('objects.groupPivotCustom')}</option>
                        </select>
                        {pivotMode === 'custom' ? (
                          <span className="tim3d-group-pivot-point">
                            {pivotPoint.map((value, index) => {
                              const axis = ['X', 'Y', 'Z'][index] ?? String(index + 1);
                              return (
                                <input
                                  key={axis}
                                  type="number"
                                  step="any"
                                  value={value}
                                  aria-label={t('objects.groupPivotPointAria', { group: group.path, axis })}
                                  disabled={pivotSaving}
                                  onChange={(event) => {
                                    const next = event.currentTarget.value;
                                    setPivotPoint((current) => {
                                      const updated: [string, string, string] = [...current];
                                      updated[index] = next;
                                      return updated;
                                    });
                                  }}
                                />
                              );
                            })}
                          </span>
                        ) : null}
                        <button
                          type="submit"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupPivotSaveAria', { group: group.path })}
                          title={t('objects.groupPivotSaveAria', { group: group.path })}
                          disabled={pivotSaving || (pivotMode === 'custom' && !customPivotValid)}
                        >
                          <Icon name="check" size={15} />
                        </button>
                        <button
                          type="button"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupPivotCancelAria')}
                          title={t('objects.groupPivotCancelAria')}
                          disabled={pivotSaving}
                          onClick={() => setPivotGroup(null)}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </form>
                    </div>
                  );
                }
                if (translateGroup === group.path) {
                  return (
                    <div
                      key={group.path}
                      className="tim3d-object-row tim3d-group-row"
                      role="listitem"
                      data-group={group.path}
                      data-editing="true"
                      data-translate-editing="true"
                    >
                      <form
                        className="tim3d-group-pivot-form tim3d-group-translate-form"
                        onSubmit={(event) => {
                          void submitGroupTranslation(event, group.path);
                        }}
                      >
                        <span className="tim3d-group-pivot-target">{group.path}</span>
                        <span className="tim3d-group-pivot-point">
                          {translateDraft.map((value, index) => {
                            const axis = ['X', 'Y', 'Z'][index] ?? String(index + 1);
                            return (
                              <input
                                key={axis}
                                type="number"
                                step="any"
                                value={value}
                                placeholder={`Δ${axis}`}
                                aria-label={t('objects.groupTranslatePointAria', { group: group.path, axis })}
                                title={t('objects.groupTranslatePointAria', { group: group.path, axis })}
                                disabled={translateSaving}
                                onChange={(event) => {
                                  const next = event.currentTarget.value;
                                  setTranslateDraft((current) => {
                                    const updated: [string, string, string] = [...current];
                                    updated[index] = next;
                                    return updated;
                                  });
                                }}
                              />
                            );
                          })}
                        </span>
                        <button
                          type="submit"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupTranslateSaveAria', { group: group.path })}
                          title={t('objects.groupTranslateSaveAria', { group: group.path })}
                          disabled={translateSaving || !translateValid}
                        >
                          <Icon name="check" size={15} />
                        </button>
                        <button
                          type="button"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupTranslateCancelAria')}
                          title={t('objects.groupTranslateCancelAria')}
                          disabled={translateSaving}
                          onClick={() => setTranslateGroup(null)}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </form>
                    </div>
                  );
                }
                if (rotateGroup === group.path) {
                  return (
                    <div
                      key={group.path}
                      className="tim3d-object-row tim3d-group-row"
                      role="listitem"
                      data-group={group.path}
                      data-editing="true"
                      data-rotate-editing="true"
                    >
                      <form
                        className="tim3d-group-pivot-form tim3d-group-rotate-form"
                        onSubmit={(event) => {
                          void submitGroupRotation(event, group.path);
                        }}
                      >
                        <span className="tim3d-group-pivot-target">{group.path}</span>
                        <span className="tim3d-group-pivot-point">
                          {rotateDraft.map((value, index) => {
                            const axis = ['X', 'Y', 'Z'][index] ?? String(index + 1);
                            return (
                              <input
                                key={axis}
                                type="number"
                                step="any"
                                value={value}
                                placeholder={`θ${axis}`}
                                aria-label={t('objects.groupRotatePointAria', { group: group.path, axis })}
                                title={t('objects.groupRotatePointAria', { group: group.path, axis })}
                                disabled={rotateSaving}
                                onChange={(event) => {
                                  const next = event.currentTarget.value;
                                  setRotateDraft((current) => {
                                    const updated: [string, string, string] = [...current];
                                    updated[index] = next;
                                    return updated;
                                  });
                                }}
                              />
                            );
                          })}
                        </span>
                        <button
                          type="submit"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupRotateSaveAria', { group: group.path })}
                          title={t('objects.groupRotateSaveAria', { group: group.path })}
                          disabled={rotateSaving || !rotateValid}
                        >
                          <Icon name="check" size={15} />
                        </button>
                        <button
                          type="button"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupRotateCancelAria')}
                          title={t('objects.groupRotateCancelAria')}
                          disabled={rotateSaving}
                          onClick={() => setRotateGroup(null)}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </form>
                    </div>
                  );
                }
                if (scaleGroup === group.path) {
                  return (
                    <div
                      key={group.path}
                      className="tim3d-object-row tim3d-group-row"
                      role="listitem"
                      data-group={group.path}
                      data-editing="true"
                      data-scale-editing="true"
                    >
                      <form
                        className="tim3d-group-pivot-form tim3d-group-scale-form"
                        onSubmit={(event) => {
                          void submitGroupScale(event, group.path);
                        }}
                      >
                        <span className="tim3d-group-pivot-target">{group.path}</span>
                        <span className="tim3d-group-pivot-point">
                          {scaleDraft.map((value, index) => {
                            const axis = ['X', 'Y', 'Z'][index] ?? String(index + 1);
                            return (
                              <input
                                key={axis}
                                type="number"
                                step="any"
                                value={value}
                                placeholder={`s${axis}`}
                                aria-label={t('objects.groupScalePointAria', { group: group.path, axis })}
                                title={t('objects.groupScalePointAria', { group: group.path, axis })}
                                disabled={scaleSaving}
                                onChange={(event) => {
                                  const next = event.currentTarget.value;
                                  setScaleDraft((current) => {
                                    const updated: [string, string, string] = [...current];
                                    updated[index] = next;
                                    return updated;
                                  });
                                }}
                              />
                            );
                          })}
                        </span>
                        <button
                          type="submit"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupScaleSaveAria', { group: group.path })}
                          title={t('objects.groupScaleSaveAria', { group: group.path })}
                          disabled={scaleSaving || !scaleValid}
                        >
                          <Icon name="check" size={15} />
                        </button>
                        <button
                          type="button"
                          className="tim3d-row-action"
                          aria-label={t('objects.groupScaleCancelAria')}
                          title={t('objects.groupScaleCancelAria')}
                          disabled={scaleSaving}
                          onClick={() => setScaleGroup(null)}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </form>
                    </div>
                  );
                }
                if (instancesGroup === group.path) {
                  return (
                    <div
                      key={group.path}
                      className="tim3d-object-row tim3d-group-row"
                      role="listitem"
                      data-group={group.path}
                      data-editing="true"
                      data-instances-editing="true"
                    >
                      <form
                        className="tim3d-group-rename tim3d-group-instances-form"
                        onSubmit={(event) => {
                          void submitGroupInstances(event, group.path);
                        }}
                      >
                        <input
                          type="text"
                          value={instancesTarget}
                          aria-label={t('objects.moveInstancesInputAria', { group: group.path })}
                          title={t('objects.moveInstancesInputTitle', { group: group.path })}
                          disabled={instancesSaving}
                          autoFocus
                          onChange={(event) => setInstancesTarget(event.currentTarget.value)}
                        />
                        <button
                          type="submit"
                          className="tim3d-row-action"
                          aria-label={t('objects.moveInstancesSaveAria', { group: group.path })}
                          title={t('objects.moveInstancesSaveAria', { group: group.path })}
                          disabled={instancesSaving || !instancesTarget.trim() || instancesTarget.trim() === group.path}
                        >
                          <Icon name="check" size={15} />
                        </button>
                        <button
                          type="button"
                          className="tim3d-row-action"
                          aria-label={t('objects.moveInstancesCancelAria')}
                          title={t('objects.moveInstancesCancelAria')}
                          disabled={instancesSaving}
                          onClick={() => {
                            setInstancesGroup(null);
                            setInstancesTarget('');
                          }}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </form>
                    </div>
                  );
                }
                if (renamingGroup === group.path) {
                  return (
                    <div
                      key={group.path}
                      className="tim3d-object-row tim3d-group-row"
                      role="listitem"
                      data-group={group.path}
                      data-editing="true"
                    >
                      <form
                        className="tim3d-group-rename"
                        onSubmit={(event) => {
                          void submitGroupRename(event, group.path);
                        }}
                      >
                        <input
                          type="text"
                          value={groupDraft}
                          aria-label={t('objects.renameGroupInput', { group: group.path })}
                          disabled={renaming}
                          autoFocus
                          onChange={(event) => setGroupDraft(event.currentTarget.value)}
                        />
                        <button
                          type="submit"
                          className="tim3d-row-action"
                          aria-label={t('objects.renameGroupSave')}
                          title={t('objects.renameGroupSave')}
                          disabled={renaming || !groupDraft.trim() || groupDraft.trim() === group.path}
                        >
                          <Icon name="check" size={15} />
                        </button>
                        <button
                          type="button"
                          className="tim3d-row-action"
                          aria-label={t('objects.renameGroupCancel')}
                          title={t('objects.renameGroupCancel')}
                          disabled={renaming}
                          onClick={() => {
                            setRenamingGroup(null);
                            setGroupDraft('');
                          }}
                        >
                          <Icon name="close" size={15} />
                        </button>
                      </form>
                    </div>
                  );
                }
                return (
                  <div
                    key={group.path}
                    className="tim3d-object-row tim3d-group-row"
                    role="listitem"
                    data-group={group.path}
                  >
                    <span className="tim3d-object-main">
                      <span className="tim3d-object-name">{group.path}</span>
                      <span className="tim3d-object-meta">
                        {t('objects.assemblyGroupMeta', { count: group.meshNodeCount })}
                        {!groupOriginIsZero(group.origin) && group.origin
                          ? ` · ${t('objects.assemblyGroupPivotMeta', {
                              x: fmt(group.origin[0], 2),
                              y: fmt(group.origin[1], 2),
                              z: fmt(group.origin[2], 2),
                              unit: snapshot.unit,
                            })}`
                          : ''}
                      </span>
                    </span>
                    {canRename ? (
                      <button
                        type="button"
                        className="tim3d-row-action"
                        aria-label={t('objects.renameGroupAria', { group: group.path })}
                        title={t('objects.renameGroupAria', { group: group.path })}
                        onClick={() => {
                          setPivotGroup(null);
                          setInstancesGroup(null);
                          setTranslateGroup(null);
                          setRotateGroup(null);
                          setScaleGroup(null);
                          setRenamingGroup(group.path);
                          setGroupDraft(group.path);
                        }}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="tim3d-pivot-action"
                      aria-label={t('objects.groupPivotAria', { group: group.path })}
                      title={t('objects.groupPivotAria', { group: group.path })}
                      onClick={() => openGroupPivot(group)}
                    >
                      <Icon name="pivot" size={15} />
                    </button>
                    {group.meshNodeCount > 0 ? (
                      <button
                        type="button"
                        className="tim3d-translate-action"
                        aria-label={t('objects.groupTranslateAria', { group: group.path })}
                        title={t('objects.groupTranslateAria', { group: group.path })}
                        onClick={() => openGroupTranslate(group.path)}
                      >
                        <Icon name="translate" size={15} />
                      </button>
                    ) : null}
                    {group.meshNodeCount > 0 && !groupHasInstanceNodes(snapshot, group.path) ? (
                      <button
                        type="button"
                        className="tim3d-rotate-action"
                        aria-label={t('objects.groupRotateAria', { group: group.path })}
                        title={t('objects.groupRotateAria', { group: group.path })}
                        onClick={() => openGroupRotate(group.path)}
                      >
                        <Icon name="rotate" size={15} />
                      </button>
                    ) : null}
                    {group.meshNodeCount > 0 && !groupHasInstanceNodes(snapshot, group.path) ? (
                      <button
                        type="button"
                        className="tim3d-scale-action"
                        aria-label={t('objects.groupScaleAria', { group: group.path })}
                        title={t('objects.groupScaleAria', { group: group.path })}
                        onClick={() => openGroupScale(group.path)}
                      >
                        <Icon name="scale" size={15} />
                      </button>
                    ) : null}
                    {directInstances ? (
                      <button
                        type="button"
                        className="tim3d-instances-action"
                        aria-label={t('objects.moveInstancesAria', { group: group.path })}
                        title={t('objects.moveInstancesAria', { group: group.path })}
                        onClick={() => openGroupInstances(group.path)}
                      >
                        <Icon name="instances" size={15} />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
          {translateGroup ? (
            <p className="tim3d-hint-line">{t('objects.assemblyTranslateHint')}</p>
          ) : rotateGroup ? (
            <p className="tim3d-hint-line">{t('objects.assemblyRotateHint')}</p>
          ) : scaleGroup ? (
            <p className="tim3d-hint-line">{t('objects.assemblyScaleHint')}</p>
          ) : assembly.groups.length > 0 ? (
            <p className="tim3d-hint-line">{t('objects.assemblyPivotHint')}</p>
          ) : null}
          {assembly.groups.some((group) => groupHasInstanceNodes(snapshot, group.path)) ? (
            <p className="tim3d-hint-line">{t('objects.assemblyInstanceHint')}</p>
          ) : null}
        </section>
      ) : null}
      {snapshot.surfaces.length > 0 ? (
        <section className="tim3d-insp-section">
          <header className="tim3d-section-head">
            <span className="tim3d-section-kicker"><Icon name="surface" size={13} /> {t('objects.surfaces')}</span>
            <span className="tim3d-count">{snapshot.surfaces.length}</span>
          </header>
          <div className="tim3d-object-list" role="list">
            {snapshot.surfaces.map((surface) => {
              const partId = surfacePartId(surface);
              const selected = partId === selectedPartId;
              const meta = t('objects.surfaceMeta', {
                gen: generatorLabel(t, surface.generator),
                u: surface.surface.controlPoints.length,
                v: surface.surface.controlPoints[0]?.length ?? 0,
                area: fmtCompact(surface.quality.area),
              });
              return (
                <div
                  key={surface.id}
                  className="tim3d-object-row"
                  role="listitem"
                  data-selected={selected ? 'true' : 'false'}
                  data-hidden={surface.visible ? 'false' : 'true'}
                >
                  <button
                    type="button"
                    className="tim3d-row-select"
                    aria-pressed={selected}
                    onClick={() => onSelectPart(partId)}
                  >
                    <span className="tim3d-swatch" style={{ backgroundColor: surface.material.color }} aria-hidden="true" />
                    <span className="tim3d-object-main">
                      <span className="tim3d-object-name">{surface.name}</span>
                      <span className="tim3d-object-meta">{meta}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tim3d-row-action"
                    aria-label={`${surface.name}: ${surface.visible ? t('objects.hide') : t('objects.show')}`}
                    title={surface.visible ? t('objects.hide') : t('objects.show')}
                    onClick={() => {
                      void Promise.resolve(onSetVisibility(partId, !surface.visible));
                    }}
                  >
                    <Icon name={surface.visible ? 'eye' : 'eyeOff'} size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {snapshot.subdivisions.length > 0 ? (
        <section className="tim3d-insp-section">
          <header className="tim3d-section-head">
            <span className="tim3d-section-kicker"><Icon name="cage" size={13} /> {t('objects.subdivisions')}</span>
            <span className="tim3d-count">{snapshot.subdivisions.length}</span>
          </header>
          <div className="tim3d-object-list" role="list">
            {snapshot.subdivisions.map((subd) => {
              const partId = subdivisionPartId(subd);
              const selected = partId === selectedPartId;
              const meta = t('objects.subdMeta', {
                scheme: schemeLabel(subd),
                level: subd.displayLevel,
                tris: subd.display.triangleCount.toLocaleString(),
              });
              return (
                <div
                  key={subd.id}
                  className="tim3d-object-row"
                  role="listitem"
                  data-selected={selected ? 'true' : 'false'}
                  data-hidden={subd.visible ? 'false' : 'true'}
                >
                  <button
                    type="button"
                    className="tim3d-row-select"
                    aria-pressed={selected}
                    onClick={() => onSelectPart(partId)}
                  >
                    <span className="tim3d-swatch" style={{ backgroundColor: subd.material.color }} aria-hidden="true" />
                    <span className="tim3d-object-main">
                      <span className="tim3d-object-name">{subd.name}</span>
                      <span className="tim3d-object-meta">{meta}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tim3d-row-action"
                    aria-label={`${subd.name}: ${subd.visible ? t('objects.hide') : t('objects.show')}`}
                    title={subd.visible ? t('objects.hide') : t('objects.show')}
                    onClick={() => {
                      void Promise.resolve(onSetVisibility(partId, !subd.visible));
                    }}
                  >
                    <Icon name={subd.visible ? 'eye' : 'eyeOff'} size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {snapshot.solids.length > 0 ? (
        <section className="tim3d-insp-section">
          <header className="tim3d-section-head">
            <span className="tim3d-section-kicker"><Icon name="solid" size={13} /> {t('objects.solids')}</span>
            <span className="tim3d-count">{snapshot.solids.length}</span>
          </header>
          <div className="tim3d-object-list" role="list">
            {snapshot.solids.map((solid) => {
              const partId = solidPartId(solid);
              const selected = partId === selectedPartId;
              return (
                <div
                  key={solid.name}
                  className="tim3d-object-row"
                  role="listitem"
                  data-selected={selected ? 'true' : 'false'}
                >
                  <button
                    type="button"
                    className="tim3d-row-select"
                    aria-pressed={selected}
                    onClick={() => onSelectPart(partId)}
                  >
                    <span className="tim3d-swatch tim3d-swatch-solid" aria-hidden="true"><Icon name="solid" size={12} /></span>
                    <span className="tim3d-object-main">
                      <span className="tim3d-object-name">{solid.name}</span>
                      <span className="tim3d-object-meta">
                        {t('objects.solidMeta', {
                          tris: solid.tris.toLocaleString(),
                          volume: fmtCompact(solid.volume),
                          unit: snapshot.unit,
                        })}
                      </span>
                      <span className="tim3d-sr-only">{solid.watertight ? t('objects.watertight') : t('objects.open')}</span>
                    </span>
                  </button>
                  <span className="tim3d-status-dot" data-tone={solid.watertight ? 'success' : 'danger'} aria-hidden="true" />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {selectedSubd ? (
        <SubdDetail
          subd={selectedSubd}
          t={t}
          callbacks={{ onSetVisibility, onSetMaterial, onDeleteSubd, onSetSubdDisplayLevel, onSetSubdLimitPreview, onSubdivideSubdCage }}
        />
      ) : null}
      {selectedSolid ? (
        <SolidDetail
          solid={selectedSolid}
          t={t}
          unit={snapshot.unit}
          groups={groupOptions}
          currentGroup={selectedCurrentGroup}
          onSetSolidGroup={onSetSolidGroup}
        />
      ) : null}
      {!selectedPartId ? <p className="tim3d-hint-line">{t('objects.selectHint')}</p> : null}
    </div>
  );
}

function MaterialEditor({
  partId,
  material,
  updatedAt,
  t,
  onSetMaterial,
}: {
  partId: string;
  material: Material;
  updatedAt: string;
  t: TFunction;
  onSetMaterial: InspectorCallbacks['onSetMaterial'];
}) {
  const [local, setLocal] = useState({
    color: material.color,
    metallic: material.metallic,
    roughness: material.roughness,
    opacity: material.opacity,
  });
  useEffect(() => {
    setLocal({
      color: material.color,
      metallic: material.metallic,
      roughness: material.roughness,
      opacity: material.opacity,
    });
  }, [updatedAt, material.color, material.metallic, material.roughness, material.opacity]);

  const commit = (key: 'metallic' | 'roughness' | 'opacity', value: number): void => {
    if (!Number.isFinite(value)) return;
    if (Math.abs(value - material[key]) < 1e-6) return;
    void Promise.resolve(onSetMaterial(partId, { [key]: value }));
  };
  const slider = (
    key: 'metallic' | 'roughness' | 'opacity',
    label: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <label className="tim3d-slider-row">
      <span className="tim3d-slider-head">
        <span>{label}</span>
        <span className="tim3d-mono">{fmt(local[key], 2)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={local[key]}
        aria-label={label}
        onChange={(event) => setLocal((prev) => ({ ...prev, [key]: Number(event.currentTarget.value) }))}
        onPointerUp={(event) => commit(key, Number(event.currentTarget.value))}
        onKeyUp={(event) => commit(key, Number(event.currentTarget.value))}
      />
    </label>
  );
  return (
    <section className="tim3d-insp-section">
      <h3>{t('surface.material.title')}</h3>
      <div className="tim3d-material-color">
        <span className="tim3d-field-label">{t('surface.material.color')}</span>
        <span className="tim3d-color-field">
          <input
            type="color"
            value={local.color}
            aria-label={t('a11y.color')}
            onChange={(event) => {
              const color = event.currentTarget.value.toUpperCase();
              setLocal((prev) => ({ ...prev, color }));
              void Promise.resolve(onSetMaterial(partId, { color }));
            }}
          />
          <span className="tim3d-mono">{local.color}</span>
        </span>
      </div>
      {slider('metallic', t('surface.material.metallic'), 0, 1, 0.01)}
      {slider('roughness', t('surface.material.roughness'), 0, 1, 0.01)}
      {slider('opacity', t('surface.material.opacity'), 0.05, 1, 0.01)}
    </section>
  );
}

function SurfacePanel({
  snapshot,
  surface,
  selectedPoint,
  t,
  callbacks,
}: {
  snapshot: StudioSnapshot;
  surface: SurfaceView;
  selectedPoint: { i: number; j: number } | null;
  t: TFunction;
  callbacks: Pick<InspectorCallbacks, 'onSelectPart' | 'onSelectPoint' | 'onSetVisibility' | 'onDeleteSurface' | 'onSetMaterial' | 'onSetPoint' | 'onSetWeight' | 'onBake'>;
}) {
  const partId = surfacePartId(surface);
  const q = surface.quality;
  const [pointDraft, setPointDraft] = useState({ x: '', y: '', z: '', weight: '' });
  const [pointError, setPointError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [thickness, setThickness] = useState('');
  const [baking, setBaking] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  const point = selectedPoint && selectedPoint.i < surface.surface.controlPoints.length && selectedPoint.j < (surface.surface.controlPoints[0]?.length ?? 0)
    ? selectedPoint
    : null;
  const controlPoint = point ? surface.surface.controlPoints[point.i]?.[point.j] : undefined;
  const controlWeight = point ? surface.surface.weights[point.i]?.[point.j] : undefined;
  const [pickI, setPickI] = useState(String(point?.i ?? 0));
  const [pickJ, setPickJ] = useState(String(point?.j ?? 0));
  const [pickError, setPickError] = useState<string | null>(null);

  useEffect(() => {
    if (point) {
      setPickI(String(point.i));
      setPickJ(String(point.j));
    }
  }, [point?.i, point?.j]);

  const pickPoint = (): void => {
    const i = Number(pickI);
    const j = Number(pickJ);
    const ui = surface.surface.controlPoints.length;
    const vj = surface.surface.controlPoints[0]?.length ?? 0;
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i >= ui || j >= vj) {
      setPickError(t('surface.point.indexInvalid'));
      return;
    }
    setPickError(null);
    callbacks.onSelectPoint(partId, i, j);
  };

  useEffect(() => {
    if (point && controlPoint && controlWeight !== undefined) {
      setPointDraft({
        x: String(Number(controlPoint[0].toPrecision(9))),
        y: String(Number(controlPoint[1].toPrecision(9))),
        z: String(Number(controlPoint[2].toPrecision(9))),
        weight: String(Number(controlWeight.toPrecision(9))),
      });
      setPointError(null);
    }
    // The control point values come from updatedAt; indices cover point selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface.updatedAt, point?.i, point?.j]);

  const suggestedThickness = useMemo(() => {
    const minSize = Math.min(...q.size);
    return Math.max(minSize * 0.04, 0.01);
  }, [q.size]);

  useEffect(() => {
    setThickness(String(Number(suggestedThickness.toPrecision(4))));
    setDeleteArmed(false);
  }, [suggestedThickness, surface.id]);

  const weights = surface.surface.weights.flat();
  const weightMin = Math.min(...weights);
  const weightMax = Math.max(...weights);
  const fullyClosed = q.boundaryClosed;

  const applyPoint = async (): Promise<void> => {
    if (!point || !controlPoint || controlWeight === undefined) return;
    setPointError(null);
    const x = Number(pointDraft.x);
    const y = Number(pointDraft.y);
    const z = Number(pointDraft.z);
    const w = Number(pointDraft.weight);
    if (![x, y, z, w].every(Number.isFinite) || w <= 0) {
      setPointError(t('surface.point.invalidNumber'));
      return;
    }
    const pointChanged = Math.abs(x - controlPoint[0]) > 1e-9 || Math.abs(y - controlPoint[1]) > 1e-9 || Math.abs(z - controlPoint[2]) > 1e-9;
    const weightChanged = Math.abs(w - controlWeight) > 1e-9;
    if (!pointChanged && !weightChanged) return;
    setApplying(true);
    try {
      if (pointChanged) await Promise.resolve(callbacks.onSetPoint(partId, point.i, point.j, [x, y, z]));
      if (weightChanged) await Promise.resolve(callbacks.onSetWeight(partId, point.i, point.j, w));
    } finally {
      setApplying(false);
    }
  };

  const bake = async (): Promise<void> => {
    const value = fullyClosed ? undefined : Number(thickness);
    if (!fullyClosed && (!Number.isFinite(value) || value! <= 0)) return;
    setBaking(true);
    try {
      await Promise.resolve(callbacks.onBake(partId, value));
    } finally {
      setBaking(false);
    }
  };

  const deleteSurface = (): void => {
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    void Promise.resolve(callbacks.onDeleteSurface(partId));
  };

  return (
    <div className="tim3d-surface-panel">
      <header className="tim3d-surface-head">
        <span className="tim3d-swatch" style={{ backgroundColor: surface.material.color }} aria-hidden="true" />
        <div className="tim3d-surface-title">
          <h3>{surface.name}</h3>
          <span className="tim3d-object-meta">{generatorLabel(t, surface.generator)}</span>
        </div>
        <button
          type="button"
          className="tim3d-icon-btn"
          aria-label={surface.visible ? t('objects.hide') : t('objects.show')}
          title={surface.visible ? t('objects.hide') : t('objects.show')}
          onClick={() => void Promise.resolve(callbacks.onSetVisibility(partId, !surface.visible))}
        >
          <Icon name={surface.visible ? 'eye' : 'eyeOff'} size={16} />
        </button>
      </header>

      {!surface.visible ? <p className="tim3d-inline-note">{t('surface.hiddenNote')}</p> : null}

      <section className="tim3d-insp-section">
        <h3>{t('surface.section.form')}</h3>
        <dl className="tim3d-kv">
          <dt>{t('surface.generator')}</dt>
          <dd>{generatorLabel(t, surface.generator)}</dd>
          <dt>{t('surface.degree')}</dt>
          <dd className="tim3d-mono">{q.degree.u} / {q.degree.v}</dd>
          <dt>{t('surface.net')}</dt>
          <dd className="tim3d-mono">{q.controlNet.u} × {q.controlNet.v}</dd>
          <dt>{t('surface.area')}</dt>
          <dd className="tim3d-mono">{fmt(q.area, 2)} {snapshot.unit}²</dd>
          <dt>{t('surface.bbox')}</dt>
          <dd><BBoxValue size={q.size} /></dd>
          <dt>{t('surface.continuity')}</dt>
          <dd className="tim3d-mono">C{q.continuityU.min} / C{q.continuityV.min}</dd>
          <dt>{t('surface.seams')}</dt>
          <dd className="tim3d-mono">{q.closedU ? '✓' : '—'} / {q.closedV ? '✓' : '—'}</dd>
          <dt>{t('surface.weightRange')}</dt>
          <dd className="tim3d-mono">{fmt(weightMin, 3)} – {fmt(weightMax, 3)}</dd>
          <dt>{t('surface.degenerate')}</dt>
          <dd className="tim3d-mono">{q.degenerateSamples}</dd>
        </dl>
      </section>

      <section className="tim3d-insp-section">
        <div className="tim3d-section-head">
          <h3>{t('surface.curvature')}</h3>
          <span className="tim3d-ramp-mini" style={{ background: CURVATURE_CSS_GRADIENT }} aria-hidden="true" />
        </div>
        <dl className="tim3d-kv">
          <dt>{t('surface.kRange')}</dt>
          <dd className="tim3d-mono">[{fmtSci(q.gaussian.min)}, {fmtSci(q.gaussian.max)}] 1/{snapshot.unit}²</dd>
          <dt>{t('surface.hRange')}</dt>
          <dd className="tim3d-mono">[{fmtSci(q.meanCurvature.min)}, {fmtSci(q.meanCurvature.max)}] 1/{snapshot.unit}</dd>
        </dl>
      </section>

      <section className="tim3d-insp-section">
        <div className="tim3d-section-head">
          <h3>{t('surface.point.title')}</h3>
          <span className="tim3d-section-note">{t('surface.point.unit', { unit: snapshot.unit })}</span>
        </div>
        <div className="tim3d-index-pick">
          <span className="tim3d-field-label">{t('surface.point.index')}</span>
          <div className="tim3d-index-controls">
            <label className="tim3d-index-field">
              <span>i</span>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={pickI}
                onChange={(event) => setPickI(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    pickPoint();
                  }
                }}
                aria-label="i"
              />
            </label>
            <label className="tim3d-index-field">
              <span>j</span>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={pickJ}
                onChange={(event) => setPickJ(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    pickPoint();
                  }
                }}
                aria-label="j"
              />
            </label>
            <button type="button" className="tim3d-btn tim3d-btn-outline" onClick={pickPoint}>
              {t('surface.point.select')}
            </button>
          </div>
          {pickError ? <p className="tim3d-inline-error" role="alert">{pickError}</p> : null}
        </div>
        {point && controlPoint && controlWeight !== undefined ? (
          <form
            className="tim3d-point-form"
            onSubmit={(event) => {
              event.preventDefault();
              void applyPoint();
            }}
          >
            <div className="tim3d-point-head">
              <span className="tim3d-point-chip">{t('surface.point.selected', { i: point.i, j: point.j })}</span>
              <span className="tim3d-hint-line">{t('surface.point.drag')}</span>
            </div>
            <div className="tim3d-point-grid">
              {(['x', 'y', 'z'] as const).map((axis) => (
                <label key={axis} className="tim3d-num-field">
                  <span>{t(`surface.point.${axis}`)}</span>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={pointDraft[axis]}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setPointDraft((prev) => ({ ...prev, [axis]: value }));
                    }}
                    aria-label={t(`surface.point.${axis}`)}
                  />
                </label>
              ))}
              <label className="tim3d-num-field tim3d-num-field-wide">
                <span>{t('surface.point.weight')}</span>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  inputMode="decimal"
                  value={pointDraft.weight}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setPointDraft((prev) => ({ ...prev, weight: value }));
                  }}
                  aria-label={t('surface.point.weight')}
                />
              </label>
            </div>
            {pointError ? <p className="tim3d-inline-error" role="alert">{pointError}</p> : null}
            <div className="tim3d-form-footer">
              <button type="submit" className="tim3d-btn tim3d-btn-primary" disabled={applying}>
                {t('surface.point.apply')}
              </button>
            </div>
          </form>
        ) : (
          <p className="tim3d-hint-line">{t('surface.point.hint')}</p>
        )}
      </section>

      <MaterialEditor partId={partId} material={surface.material} updatedAt={surface.updatedAt} t={t} onSetMaterial={callbacks.onSetMaterial} />

      <section className="tim3d-insp-section">
        <h3>{t('surface.bake.title')}</h3>
        <p className="tim3d-hint-line">{t('surface.bake.hint')}</p>
        {!fullyClosed ? (
          <label className="tim3d-num-field">
            <span>{t('surface.bake.thickness')}</span>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={thickness}
              onChange={(event) => setThickness(event.currentTarget.value)}
              aria-label={t('surface.bake.thickness')}
            />
            <span className="tim3d-field-unit">{snapshot.unit}</span>
          </label>
        ) : (
          <p className="tim3d-fact-inline">{t('surface.bake.closed')}</p>
        )}
        <div className="tim3d-form-footer">
          <button
            type="button"
            className="tim3d-btn tim3d-btn-outline"
            onClick={() => void bake()}
            disabled={baking || (!fullyClosed && !(Number(thickness) > 0))}
            aria-label={t('a11y.bake')}
          >
            <Icon name="solid" size={14} />
            {baking ? t('surface.bake.working') : t('surface.bake.button')}
          </button>
        </div>
      </section>

      <section className="tim3d-insp-section tim3d-danger-section">
        <button
          type="button"
          className="tim3d-btn tim3d-btn-danger"
          onClick={deleteSurface}
          onBlur={() => setDeleteArmed(false)}
          aria-label={t('a11y.delete')}
        >
          <Icon name="trash" size={14} />
          {deleteArmed ? t('surface.deleteConfirm') : t('surface.delete')}
        </button>
      </section>
    </div>
  );
}

function SubdDetail({
  subd,
  t,
  callbacks,
}: {
  subd: SubdivisionView;
  t: TFunction;
  callbacks: Pick<InspectorCallbacks, 'onSetVisibility' | 'onSetMaterial' | 'onDeleteSubd' | 'onSetSubdDisplayLevel' | 'onSetSubdLimitPreview' | 'onSubdivideSubdCage'>;
}) {
  const partId = subdivisionPartId(subd);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [levelDraft, setLevelDraft] = useState(subd.displayLevel);
  useEffect(() => {
    setDeleteArmed(false);
  }, [subd.id]);
  useEffect(() => {
    setLevelDraft(subd.displayLevel);
  }, [subd.displayLevel, subd.id]);

  const commitLevel = (value: number): void => {
    const level = Math.round(value);
    if (level === subd.displayLevel) return;
    void Promise.resolve(callbacks.onSetSubdDisplayLevel(partId, level));
  };

  const deleteSubd = (): void => {
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    void Promise.resolve(callbacks.onDeleteSubd(partId));
  };

  return (
    <div className="tim3d-surface-panel">
      <header className="tim3d-surface-head">
        <span className="tim3d-swatch" style={{ backgroundColor: subd.material.color }} aria-hidden="true" />
        <div className="tim3d-surface-title">
          <h3>{subd.name}</h3>
          <span className="tim3d-object-meta">{schemeLabel(subd)}</span>
        </div>
        <button
          type="button"
          className="tim3d-icon-btn"
          aria-label={subd.visible ? t('objects.hide') : t('objects.show')}
          title={subd.visible ? t('objects.hide') : t('objects.show')}
          onClick={() => void Promise.resolve(callbacks.onSetVisibility(partId, !subd.visible))}
        >
          <Icon name={subd.visible ? 'eye' : 'eyeOff'} size={16} />
        </button>
      </header>

      {!subd.visible ? <p className="tim3d-inline-note">{t('subd.hiddenNote')}</p> : null}

      <section className="tim3d-insp-section">
        <h3>{t('subd.section')}</h3>
        <dl className="tim3d-kv">
          <dt>{t('subd.scheme')}</dt>
          <dd>{schemeLabel(subd)}</dd>
          <dt>{t('subd.cage')}</dt>
          <dd className="tim3d-mono">
            {t('subd.cageValue', {
              v: subd.cage.vertexCount,
              e: subd.cage.edgeCount,
              f: subd.cage.faceCount,
            })}
          </dd>
          <dt>{t('subd.faceTypes')}</dt>
          <dd className="tim3d-mono">{subd.topology.triangleFaceCount} / {subd.topology.quadFaceCount} / {subd.topology.ngonFaceCount}</dd>
          <dt>{t('subd.irregularVertices')}</dt>
          <dd className="tim3d-mono">{subd.topology.irregularInteriorVertexCount}</dd>
          <dt>{t('subd.boundaryLoops')}</dt>
          <dd className="tim3d-mono">{subd.cage.boundaryLoops}</dd>
          <dt>{t('subd.components')}</dt>
          <dd className="tim3d-mono">{subd.cage.components}</dd>
          <dt>{t('subd.closed')}</dt>
          <dd className="tim3d-mono">{subd.cage.closed ? '✓' : '—'}</dd>
          <dt>{t('subd.euler')}</dt>
          <dd className="tim3d-mono">{subd.cage.eulerCharacteristic}</dd>
          <dt>{t('subd.genus')}</dt>
          <dd className="tim3d-mono">{subd.cage.genus === null ? '—' : subd.cage.genus}</dd>
          <dt>{t('subd.creases')}</dt>
          <dd className="tim3d-mono">{subd.cage.creaseEdgeCount}</dd>
          <dt>{t('subd.semiSharp')}</dt>
          <dd className="tim3d-mono">{subd.cage.semiSharpEdgeCount}</dd>
          <dt>{t('subd.corners')}</dt>
          <dd className="tim3d-mono">{subd.cage.cornerCount}</dd>
          <dt>{t('subd.display')}</dt>
          <dd className="tim3d-mono">
            {t('subd.displayValue', {
              v: subd.display.vertexCount.toLocaleString(),
              t: subd.display.triangleCount.toLocaleString(),
            })}
          </dd>
        </dl>
        {subd.topology.notes.length > 0 ? (
          <div>
            <p className="tim3d-hint-line">{t('subd.topologyNotes')}</p>
            {subd.topology.notes.map((note, index) => (
              <p key={index} className="tim3d-hint-line">{note}</p>
            ))}
          </div>
        ) : null}
        <label className="tim3d-slider-row">
          <span className="tim3d-slider-head">
            <span>{t('subd.displayLevel')}</span>
            <span className="tim3d-mono">{levelDraft}</span>
          </span>
          <input
            type="range"
            min={0}
            max={4}
            step={1}
            value={levelDraft}
            aria-label={t('subd.displayLevel')}
            onChange={(event) => setLevelDraft(Number(event.currentTarget.value))}
            onPointerUp={(event) => commitLevel(Number(event.currentTarget.value))}
            onKeyUp={(event) => commitLevel(Number(event.currentTarget.value))}
          />
        </label>
        <button
          type="button"
          className="tim3d-btn tim3d-btn-outline"
          onClick={() => void Promise.resolve(callbacks.onSubdivideSubdCage(partId))}
          title={t('subd.applyCageHint')}
        >
          {t('subd.applyCageLevel')}
        </button>
        <button
          type="button"
          className="tim3d-btn tim3d-btn-outline"
          aria-pressed={subd.limitPreview}
          aria-label={t('subd.limitPreview')}
          title={t('subd.limitPreviewHint')}
          onClick={() => void Promise.resolve(callbacks.onSetSubdLimitPreview(partId, !subd.limitPreview))}
        >
          {subd.limitPreview ? t('subd.limitPreviewOn') : t('subd.limitPreview')}
        </button>
        <p className="tim3d-hint-line">{t('subd.limitPreviewHint')}</p>
        {subd.cage.creaseEdgeCount + subd.cage.semiSharpEdgeCount + subd.cage.cornerCount > 0 ? (
          <p className="tim3d-hint-line">{t('subd.limitPreviewTagNote')}</p>
        ) : null}
        <p className="tim3d-hint-line">{t('subd.editHint')}</p>
      </section>

      <MaterialEditor
        partId={partId}
        material={subd.material}
        updatedAt={subd.updatedAt}
        t={t}
        onSetMaterial={callbacks.onSetMaterial}
      />

      <section className="tim3d-insp-section tim3d-danger-section">
        <button
          type="button"
          className="tim3d-btn tim3d-btn-danger"
          onClick={deleteSubd}
          onBlur={() => setDeleteArmed(false)}
          aria-label={t('a11y.deleteSubd')}
        >
          <Icon name="trash" size={14} />
          {deleteArmed ? t('subd.deleteConfirm') : t('subd.delete')}
        </button>
      </section>
    </div>
  );
}

export function Inspector({
  snapshot,
  selectedPartId,
  selectedPoint,
  tab,
  t,
  onTabChange,
  onClose,
  onSelectPart,
  onSelectPoint,
  onSetVisibility,
  onDeleteSurface,
  onDeleteSubd,
  onSetSubdDisplayLevel,
  onSetSubdLimitPreview,
  onSubdivideSubdCage,
  onSetMaterial,
  onSetPoint,
  onSetWeight,
  onBake,
  onSetSolidGroup,
  onRenameGroup,
  onSetGroupPivot,
  onMoveInstances,
  onTranslateGroup,
  onRotateGroup,
  onScaleGroup,
}: InspectorProps) {
  const selectedNurbs = snapshot.surfaces.find((surface) => surfacePartId(surface) === selectedPartId) ?? null;
  const objectCount = snapshot.surfaces.length + snapshot.subdivisions.length + snapshot.solids.length;
  return (
    <aside className="tim3d-inspector" aria-label={t('inspector.title')}>
      <header className="tim3d-insp-head">
        <div>
          <span className="tim3d-eyebrow">{t('brand.kicker')}</span>
          <h2>{t('inspector.title')}</h2>
        </div>
        <button type="button" className="tim3d-icon-btn" aria-label={t('inspector.close')} title={t('inspector.close')} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="tim3d-insp-tabs" role="tablist" aria-label={t('a11y.tabs')}>
        <TabButton active={tab === 'objects'} label={t('inspector.tab.objects')} count={objectCount} onClick={() => onTabChange('objects')} />
        <TabButton active={tab === 'surface'} label={t('inspector.tab.surface')} onClick={() => onTabChange('surface')} />
        <TabButton active={tab === 'design'} label={t('inspector.tab.design')} count={snapshot.design.intents.length} onClick={() => onTabChange('design')} />
        <TabButton active={tab === 'history'} label={t('inspector.tab.history')} onClick={() => onTabChange('history')} />
      </div>
      <div className="tim3d-insp-content" role="tabpanel">
        {tab === 'objects' ? (
          <ObjectsPanel
            snapshot={snapshot}
            selectedPartId={selectedPartId}
            t={t}
            onSelectPart={onSelectPart}
            onSetVisibility={onSetVisibility}
            onSetMaterial={onSetMaterial}
            onDeleteSubd={onDeleteSubd}
            onSetSubdDisplayLevel={onSetSubdDisplayLevel}
            onSetSubdLimitPreview={onSetSubdLimitPreview}
            onSubdivideSubdCage={onSubdivideSubdCage}
            onSetSolidGroup={onSetSolidGroup}
            onRenameGroup={onRenameGroup}
            onSetGroupPivot={onSetGroupPivot}
            onMoveInstances={onMoveInstances}
            onTranslateGroup={onTranslateGroup}
            onRotateGroup={onRotateGroup}
            onScaleGroup={onScaleGroup}
          />
        ) : null}
        {tab === 'surface' ? (
          selectedNurbs ? (
            <SurfacePanel
              key={selectedNurbs.id}
              snapshot={snapshot}
              surface={selectedNurbs}
              selectedPoint={selectedPoint}
              t={t}
              callbacks={{
                onSelectPart,
                onSelectPoint,
                onSetVisibility,
                onDeleteSurface,
                onSetMaterial,
                onSetPoint,
                onSetWeight,
                onBake,
              }}
            />
          ) : (
            <div className="tim3d-panel-empty">
              <span className="tim3d-panel-empty-icon"><Icon name="surface" size={22} /></span>
              <p className="tim3d-panel-empty-title">{t('surface.emptyTitle')}</p>
              <p className="tim3d-hint-line">{t('surface.emptyBody')}</p>
            </div>
          )
        ) : null}
        {tab === 'history' ? <HistoryPanel history={snapshot.history} t={t} /> : null}
        {tab === 'design' ? <DesignPanel snapshot={snapshot} t={t} /> : null}
      </div>
    </aside>
  );
}

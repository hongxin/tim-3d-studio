/** The full-screen 3D Studio view: transport, live viewport, workbench toolbar and empty state. */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StudioAction, StudioSnapshot } from '../shared/contract.js';
import type { Vec3 } from '../core/math.js';
import {
  downloadStudioExport,
  fetchSnapshot,
  postAction,
  streamStudioEvents,
} from './api.js';
import { en } from './locales.js';
import type { TFunction } from './format.js';
import Viewport, { type ViewportHandle } from './Viewport.js';
import { Inspector, type InspectorTab } from './Inspector.js';
import { Icon } from './Icon.js';
import type { CurvatureMode } from './curvature.js';
import type { ViewPreset } from './studio-renderer.js';
import { StudioTopbar } from './StudioTopbar.js';
import {
  reconcileSelection,
  type Selection,
  type StudioMenuId,
  type StudioSyncStatus,
} from './studio-view-model.js';
import studioCss from './studio.css';

export interface StudioViewProps {
  sessionId?: string;
  t?: TFunction;
  // DSH contributes further Conversation props; the studio ignores them by design.
}

type ToastKind = 'info' | 'error' | 'success';
type StudyId = 'aurora' | 'vessel' | 'sail';
type InspectorCallbacks = React.ComponentProps<typeof Inspector>;

const FALLBACK_T: TFunction = (key, params) => {
  let text = en[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
};

const STUDIES: Array<{ id: StudyId; nameKey: string; noteKey: string }> = [
  { id: 'aurora', nameKey: 'study.aurora.name', noteKey: 'study.aurora.note' },
  { id: 'vessel', nameKey: 'study.vessel.name', noteKey: 'study.vessel.note' },
  { id: 'sail', nameKey: 'study.sail.name', noteKey: 'study.sail.note' },
];

function partSurfaceId(partId: string): string | null {
  return partId.startsWith('nurbs:') ? partId.slice('nurbs:'.length) : null;
}

function partSubdId(partId: string): string | null {
  return partId.startsWith('subdivision:') ? partId.slice('subdivision:'.length) : null;
}

/** Compact vector illustrations for the three starter studies. */
function StudyArt({ id }: { id: StudyId }) {
  if (id === 'aurora') {
    return (
      <svg viewBox="0 0 96 72" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="tim3d-art-aurora" x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0" stopColor="#E9F994" />
            <stop offset="1" stopColor="#93AF35" />
          </linearGradient>
        </defs>
        <ellipse cx="48" cy="57" rx="35" ry="6" fill="#171A1E" />
        <path d="M12 50C23 22 37 14 50 25C59 33 68 39 84 44C70 43 62 46 53 51C39 59 26 56 12 50Z" fill="url(#tim3d-art-aurora)" />
        <path d="M12 50C27 42 43 40 57 44C68 47 77 46 86 44" fill="none" stroke="#FF8A5B" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'vessel') {
    return (
      <svg viewBox="0 0 96 72" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="tim3d-art-vessel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FBF5E9" />
            <stop offset="0.55" stopColor="#D6CDBC" />
            <stop offset="1" stopColor="#91897B" />
          </linearGradient>
        </defs>
        <ellipse cx="48" cy="60" rx="28" ry="5.5" fill="#171A1E" />
        <ellipse cx="48" cy="57" rx="34" ry="4" fill="none" stroke="#C89C4A" strokeWidth="2" />
        <path d="M32 15C24 25 23 36 26 46C28 53 34 57 41 58H55C63 56 69 52 71 45C73 34 70 23 63 15C55 12 40 12 32 15Z" fill="url(#tim3d-art-vessel)" />
        <ellipse cx="48" cy="15.5" rx="15.5" ry="4.2" fill="#2B2E33" />
        <path d="M34 15.5C38 18 58 18 62 15.5" fill="none" stroke="#F3EEE2" strokeWidth="1.2" strokeOpacity=".6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 96 72" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="tim3d-art-sail" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B6F1E5" />
          <stop offset="1" stopColor="#56A99C" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="59" rx="28" ry="5" fill="#171A1E" />
      <path d="M16 44C31 20 43 34 52 23C63 10 76 24 83 39C69 51 56 46 45 55C35 63 25 57 16 44Z" fill="url(#tim3d-art-sail)" />
      <path d="M16 44C31 20 43 34 52 23C63 10 76 24 83 39M27 32C35 43 42 43 51 37C60 31 69 34 76 44M25 51C35 39 43 39 51 33C59 27 69 29 79 42" fill="none" stroke="#0F2221" strokeOpacity=".36" strokeWidth="1" />
    </svg>
  );
}

function EmptyState({
  t,
  busy,
  busyStudy,
  onStudy,
}: {
  t: TFunction;
  busy: boolean;
  busyStudy: StudyId | null;
  onStudy(id: StudyId): void;
}) {
  return (
    <div className="tim3d-empty">
      <div className="tim3d-empty-inner">
        <section className="tim3d-empty-copy" aria-labelledby="tim3d-empty-title">
          <span className="tim3d-eyebrow">{t('empty.eyebrow')}</span>
          <h1 id="tim3d-empty-title">{t('empty.title')}</h1>
          <p className="tim3d-empty-body">{t('empty.body')}</p>
          <div className="tim3d-chat-hint">
            <span className="tim3d-chat-hint-arrow" aria-hidden="true">←</span>
            <span>{t('empty.chatHint')}</span>
          </div>
        </section>
        <section className="tim3d-study-shelf" aria-label={t('empty.studies')}>
          <div className="tim3d-shelf-head">
            <span className="tim3d-eyebrow">{t('empty.studies')}</span>
            {busy ? <span className="tim3d-shelf-status">{t('empty.loading')}</span> : null}
          </div>
          <div className="tim3d-study-list">
            {STUDIES.map((study, index) => (
              <button
                key={study.id}
                type="button"
                className="tim3d-study-card"
                disabled={busy}
                onClick={() => onStudy(study.id)}
                aria-busy={busyStudy === study.id}
              >
                <span className="tim3d-study-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className="tim3d-study-art"><StudyArt id={study.id} /></span>
                <span className="tim3d-study-text">
                  <span className="tim3d-study-name">{t(study.nameKey)}</span>
                  <span className="tim3d-study-note">{t(study.noteKey)}</span>
                </span>
                <span className="tim3d-study-go" aria-hidden="true"><Icon name="arrowUpRight" size={14} /></span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Veil({
  t,
  error,
  onRetry,
}: {
  t: TFunction;
  error: string | null;
  onRetry?(): void;
}) {
  if (error) {
    return (
      <div className="tim3d-veil" role="alert">
        <div className="tim3d-veil-icon"><Icon name="warning" size={20} /></div>
        <h2>{t('stage.errorTitle')}</h2>
        <p>{error}</p>
        {onRetry ? (
          <button type="button" className="tim3d-btn tim3d-btn-primary" onClick={onRetry}>
            {t('stage.retry')}
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="tim3d-veil" role="status">
      <span className="tim3d-spinner" aria-hidden="true" />
      <p>{t('stage.loading')}</p>
    </div>
  );
}

export default function StudioView(props: StudioViewProps) {
  const sessionId = props.sessionId ?? 'default';
  const t0 = typeof props.t === 'function' ? props.t : FALLBACK_T;
  const tRef = useRef(t0);
  tRef.current = t0;
  const t = t0;

  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>({ partId: null, point: null });
  const [showAllCages, setShowAllCages] = useState(false);
  const [showIso, setShowIso] = useState(true);
  const [curvatureMode, setCurvatureMode] = useState<CurvatureMode>('off');
  const [activeTab, setActiveTab] = useState<InspectorTab>('objects');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<StudioMenuId>(null);
  const [busyCount, setBusyCount] = useState(0);
  const [exporting, setExporting] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState<StudyId | null>(null);
  const [syncStatus, setSyncStatus] = useState<StudioSyncStatus>('connecting');
  const [toast, setToast] = useState<{ id: number; kind: ToastKind; message: string } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<ViewportHandle | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const sessionRef = useRef(sessionId);
  const snapshotRef = useRef<StudioSnapshot | null>(null);
  const selectionRef = useRef<Selection>({ partId: null, point: null });
  const fetchSeqRef = useRef(0);
  const toastSeqRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAgentToastRef = useRef(0);
  const inspectorWasOpenRef = useRef(false);

  useLayoutEffect(() => {
    const width = rootRef.current?.getBoundingClientRect().width ?? window.innerWidth;
    setInspectorOpen(width > 1060);
  }, []);

  // The DSH 0.3.0 conversation view can be a scrolling content area. A
  // full-height plugin view must not let its inspector list stretch the
  // canvas below the fold: size the studio to the visible scroll viewport,
  // and let the inspector own its internal scrolling.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let host: HTMLElement | null = root.parentElement;
    while (host && host !== document.body && host !== document.documentElement) {
      const style = getComputedStyle(host);
      if (/(auto|scroll|overlay)/.test(style.overflowY) && host.clientHeight > 0) break;
      host = host.parentElement;
    }
    if (!host || host === document.body || host === document.documentElement) return undefined;
    const appliedHost = host;
    const fitToHost = (): void => {
      const height = appliedHost.clientHeight;
      if (height > 0) root.style.height = `${height}px`;
    };
    fitToHost();
    const observer = new ResizeObserver(fitToHost);
    observer.observe(appliedHost);
    window.addEventListener('resize', fitToHost);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitToHost);
      root.style.removeProperty('height');
    };
  }, [sessionId]);

  const visibleSnapshot = snapshot && snapshot.sessionId === sessionId ? snapshot : null;
  const hasContent = Boolean(visibleSnapshot && (visibleSnapshot.surfaces.length > 0 || visibleSnapshot.subdivisions.length > 0 || visibleSnapshot.solids.length > 0));
  const busy = busyCount > 0;
  const selectedNurbs = useMemo(
    () => (visibleSnapshot?.surfaces.find((s) => `nurbs:${s.id}` === selection.partId) ?? null),
    [visibleSnapshot, selection.partId],
  );
  const curvatureSurfaceLabel = selectedNurbs && selectedNurbs.visible ? selectedNurbs.name : t('stage.curvature.all');
  const selectedCageVisible = Boolean(selectedNurbs && selectedNurbs.visible);
  const cageLabel = selectedCageVisible ? t('toolbar.cageOthers') : t('toolbar.cage');
  const cageTitle = selectedCageVisible ? t('toolbar.cageOthersTitle') : t('toolbar.cageTitle');

  const showToast = useCallback((kind: ToastKind, message: string): void => {
    toastSeqRef.current += 1;
    const id = toastSeqRef.current;
    setToast({ id, kind, message });
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const changeSelection = useCallback((next: Selection): void => {
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const applySnapshot = useCallback(
    (snap: StudioSnapshot): void => {
      if (!snap || snap.sessionId !== sessionRef.current) return;
      const current = snapshotRef.current;
      if (current && current.sessionId === snap.sessionId && snap.revision < current.revision) return;
      snapshotRef.current = snap;
      setSnapshot(snap);
      setInitialLoading(false);
      setInitialError(null);
      const nextSelection = reconcileSelection(snap, selectionRef.current);
      if (nextSelection) changeSelection(nextSelection);
    },
    [changeSelection],
  );

  const refreshSnapshot = useCallback(
    async (silent: boolean, signal?: AbortSignal): Promise<boolean> => {
      const seq = ++fetchSeqRef.current;
      try {
        const snap = await fetchSnapshot(sessionRef.current, signal);
        if (seq !== fetchSeqRef.current) return false;
        if (snap.sessionId !== sessionRef.current) return false;
        applySnapshot(snap);
        return true;
      } catch (error) {
        if (signal?.aborted) return false;
        if (!silent && seq === fetchSeqRef.current) {
          setInitialLoading(false);
          setInitialError(error instanceof Error ? error.message : String(error));
        }
        return false;
      }
    },
    [applySnapshot],
  );

  // Session switch: reset all panel state and load the document once.
  useEffect(() => {
    sessionRef.current = sessionId;
    snapshotRef.current = null;
    fetchSeqRef.current += 1;
    setSnapshot(null);
    setInitialLoading(true);
    setInitialError(null);
    changeSelection({ partId: null, point: null });
    setShowAllCages(false);
    setShowIso(true);
    setCurvatureMode('off');
    setActiveTab('objects');
    setOpenMenu(null);
    setBusyCount(0);
    setExporting(null);
    setDemoBusy(null);
    setToast(null);
    setSyncStatus('connecting');
    lastAgentToastRef.current = 0;
    const controller = new AbortController();
    void refreshSnapshot(false, controller.signal);
    return () => controller.abort();
  }, [sessionId, refreshSnapshot, changeSelection]);

  // Server-sent revision stream with reconnect and full refresh on every (re)connect.
  useEffect(() => {
    let stopped = false;
    let controller: AbortController | null = null;
    let attempt = 0;
    const handleEvent = (event: { revision: number; actor: string; sessionId: string }): void => {
      if (event.sessionId !== sessionRef.current) return;
      const current = snapshotRef.current;
      if (!current || event.revision > current.revision) {
        if (event.actor === 'agent' && current) {
          const now = performance.now();
          if (now - lastAgentToastRef.current > 2000) {
            lastAgentToastRef.current = now;
            showToast('info', tRef.current('toast.agent'));
          }
        }
        void refreshSnapshot(true);
      }
    };
    const run = async (): Promise<void> => {
      while (!stopped) {
        controller = new AbortController();
        setSyncStatus(attempt === 0 ? 'connecting' : 'reconnecting');
        try {
          await streamStudioEvents(sessionId, handleEvent, controller.signal, () => {
            attempt = 0;
            setSyncStatus('live');
            void refreshSnapshot(true);
          });
          if (stopped) break;
        } catch (error) {
          if (stopped) break;
          if ((error as { name?: string } | null)?.name === 'AbortError') break;
        }
        if (stopped) break;
        setSyncStatus('reconnecting');
        attempt += 1;
        const delay = Math.min(8000, 600 + attempt * 850);
        await new Promise<void>((resolve) => setTimeout(resolve, delay));
      }
    };
    void run();
    return () => {
      stopped = true;
      controller?.abort();
    };
  }, [sessionId, refreshSnapshot, showToast]);

  // Menus close on outside pointer-down, Escape, or session change.
  useEffect(() => {
    if (!openMenu) return undefined;
    const onPointerDown = (event: PointerEvent): void => {
      if (!toolbarRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const runAction = useCallback(
    async (action: StudioAction, opts?: { successToast?: string }): Promise<boolean> => {
      setBusyCount((n) => n + 1);
      try {
        const response = await postAction(sessionRef.current, action);
        if (response.ok && response.snapshot) {
          applySnapshot(response.snapshot);
          if (opts?.successToast) showToast('success', opts.successToast);
          return true;
        }
        showToast('error', response.error ?? tRef.current('toast.failed'));
        return false;
      } catch (error) {
        showToast(
          'error',
          `${tRef.current('toast.failed')}: ${error instanceof Error ? error.message : String(error)}`,
        );
        return false;
      } finally {
        setBusyCount((n) => Math.max(0, n - 1));
      }
    },
    [applySnapshot, showToast],
  );

  const selectPart = useCallback(
    (partId: string | null): void => {
      if (!partId) {
        changeSelection({ partId: null, point: null });
        return;
      }
      const snap = snapshotRef.current;
      if (!snap) return;
      const nurbs = snap.surfaces.find((s) => `nurbs:${s.id}` === partId);
      const solid = snap.solids.find((s) => `sculta:${s.name}` === partId);
      const subd = snap.subdivisions.find((s) => `subdivision:${s.id}` === partId);
      if (!nurbs && !solid && !subd) return;
      changeSelection({ partId, point: null });
      setActiveTab(nurbs ? 'surface' : 'objects');
      setInspectorOpen(true);
      setOpenMenu(null);
    },
    [changeSelection],
  );

  const selectPoint = useCallback(
    (partId: string, i: number, j: number): void => {
      changeSelection({ partId, point: { i, j } });
      setActiveTab('surface');
      setInspectorOpen(true);
    },
    [changeSelection],
  );

  const pointCommit = useCallback(
    async (partId: string, i: number, j: number, point: Vec3): Promise<boolean> => {
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return false;
      return runAction({ action: 'setPoint', surfaceId, i, j, point, mode: 'single' });
    },
    [runAction],
  );

  const setPoint = useCallback(
    async (partId: string, i: number, j: number, point: Vec3): Promise<void> => {
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return;
      await runAction({ action: 'setPoint', surfaceId, i, j, point, mode: 'single' });
    },
    [runAction],
  );

  const setWeight = useCallback(
    async (partId: string, i: number, j: number, weight: number): Promise<void> => {
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return;
      await runAction({ action: 'setWeight', surfaceId, i, j, weight, mode: 'single' });
    },
    [runAction],
  );

  const setVisibility = useCallback(
    async (partId: string, visible: boolean): Promise<void> => {
      const subdId = partSubdId(partId);
      if (subdId) {
        await runAction({ action: 'setSubdVisibility', subdId, visible });
        return;
      }
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return;
      await runAction({ action: 'setVisibility', surfaceId, visible });
    },
    [runAction],
  );

  const setMaterial = useCallback(
    async (
      partId: string,
      patch: { color?: string; metallic?: number; roughness?: number; opacity?: number },
    ): Promise<void> => {
      const subdId = partSubdId(partId);
      if (subdId) {
        await runAction({ action: 'setSubdMaterial', subdId, ...patch });
        return;
      }
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return;
      await runAction({ action: 'setMaterial', surfaceId, ...patch });
    },
    [runAction],
  );

  const setSolidGroup = useCallback(
    async (part: string, group: string): Promise<boolean> => runAction({ action: 'setSolidGroup', part, group }),
    [runAction],
  );

  const renameGroup = useCallback(
    async (from: string, to: string): Promise<boolean> => runAction({ action: 'renameGroup', from, to }),
    [runAction],
  );

  const setGroupPivot = useCallback(
    async (group: string, pivot: string | Vec3): Promise<boolean> => runAction({ action: 'setGroupPivot', group, pivot }),
    [runAction],
  );

  const moveInstances = useCallback(
    async (from: string, to: string): Promise<boolean> => runAction({ action: 'moveInstances', from, to }),
    [runAction],
  );

  const translateGroup = useCallback(
    async (group: string, by: Vec3): Promise<boolean> => runAction({ action: 'translateGroup', group, by }),
    [runAction],
  );

  const rotateGroup = useCallback(
    async (group: string, rotateDeg: Vec3): Promise<boolean> => runAction({ action: 'rotateGroup', group, rotateDeg }),
    [runAction],
  );

  const scaleGroup = useCallback(
    async (group: string, scale: Vec3): Promise<boolean> => runAction({ action: 'scaleGroup', group, scale }),
    [runAction],
  );

  const deleteSurface = useCallback(
    async (partId: string): Promise<void> => {
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return;
      const ok = await runAction({ action: 'deleteSurface', surfaceId });
      if (ok) setActiveTab('objects');
    },
    [runAction],
  );

  const deleteSubd = useCallback(
    async (partId: string): Promise<void> => {
      const subdId = partSubdId(partId);
      if (!subdId) return;
      const ok = await runAction({ action: 'deleteSubd', subdId });
      if (ok) setActiveTab('objects');
    },
    [runAction],
  );

  const setSubdDisplayLevel = useCallback(
    async (partId: string, level: number): Promise<void> => {
      const subdId = partSubdId(partId);
      if (!subdId) return;
      await runAction({ action: 'setSubdDisplayLevel', subdId, level });
    },
    [runAction],
  );

  const setSubdLimitPreview = useCallback(
    async (partId: string, limitPreview: boolean): Promise<void> => {
      const subdId = partSubdId(partId);
      if (!subdId) return;
      await runAction({ action: 'setSubdLimitPreview', subdId, limitPreview });
    },
    [runAction],
  );

  const subdivideSubdCage = useCallback(
    async (partId: string): Promise<void> => {
      const subdId = partSubdId(partId);
      if (!subdId) return;
      await runAction({ action: 'subdivideSubdCage', subdId, levels: 1 });
    },
    [runAction],
  );

  const bakeSurface = useCallback(
    async (partId: string, thickness?: number): Promise<void> => {
      const surfaceId = partSurfaceId(partId);
      if (!surfaceId) return;
      await runAction(
        {
          action: 'bakeSurface',
          surfaceId,
          ...(thickness !== undefined ? { thickness } : {}),
          hideSource: true,
        },
        { successToast: tRef.current('toast.baked') },
      );
    },
    [runAction],
  );

  const loadDemo = useCallback(
    async (study: StudyId): Promise<void> => {
      if (demoBusy || busy) return;
      setDemoBusy(study);
      try {
        const ok = await runAction({ action: 'demo', example: study });
        if (ok) {
          setActiveTab('objects');
          setInspectorOpen(true);
          setOpenMenu(null);
          showToast('info', tRef.current('toast.demo'));
        }
      } finally {
        setDemoBusy(null);
      }
    },
    [busy, demoBusy, runAction, showToast],
  );

  const retry = useCallback((): void => {
    setInitialLoading(true);
    setInitialError(null);
    void refreshSnapshot(false);
  }, [refreshSnapshot]);

  const undo = useCallback((): void => {
    if (!visibleSnapshot?.canUndo || busy) return;
    void runAction({ action: 'undo' });
  }, [busy, runAction, visibleSnapshot?.canUndo]);

  const redo = useCallback((): void => {
    if (!visibleSnapshot?.canRedo || busy) return;
    void runAction({ action: 'redo' });
  }, [busy, runAction, visibleSnapshot?.canRedo]);

  const fitView = useCallback((): void => {
    viewportRef.current?.fitView();
    setOpenMenu(null);
  }, []);

  // Opening or closing the inspector changes the viewport width. Re-frame the
  // current scene after the layout settles so the model stays in its View all
  // composition instead of only adapting the projection.
  const fitAfterLayout = useCallback((): void => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        viewportRef.current?.fitView();
      });
    });
  }, []);

  useEffect(() => {
    if (!hasContent) return;
    if (inspectorWasOpenRef.current === inspectorOpen) return;
    inspectorWasOpenRef.current = inspectorOpen;
    fitAfterLayout();
  }, [fitAfterLayout, hasContent, inspectorOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== 'Home') return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      }
      const root = rootRef.current;
      if (!root || root.getClientRects().length === 0) return;
      event.preventDefault();
      fitView();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fitView]);

  const setView = useCallback((preset: ViewPreset): void => {
    viewportRef.current?.setView(preset);
    setOpenMenu(null);
  }, []);

  const cycleCurvature = useCallback((): void => {
    setCurvatureMode((mode) => (mode === 'off' ? 'gaussian' : mode === 'gaussian' ? 'mean' : 'off'));
  }, []);

  const exportFile = useCallback(
    async (format: string): Promise<void> => {
      setOpenMenu(null);
      if (exporting !== null) return;
      setExporting(format);
      try {
        await downloadStudioExport(sessionRef.current, format, { view: 'iso', size: 1600 });
        showToast('success', tRef.current('toast.exported'));
      } catch (error) {
        showToast(
          'error',
          `${tRef.current('export.failed')}: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setExporting(null);
      }
    },
    [exporting, showToast],
  );

  const exportTurnaround = useCallback(
    async (): Promise<void> => {
      setOpenMenu(null);
      if (exporting !== null) return;
      setExporting('png-turnaround');
      try {
        await downloadStudioExport(sessionRef.current, 'png', {
          view: 'turnaround',
          size: 2048,
          labels: true,
        });
        showToast('success', tRef.current('toast.exported'));
      } catch (error) {
        showToast(
          'error',
          `${tRef.current('export.failed')}: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setExporting(null);
      }
    },
    [exporting, showToast],
  );

  const inspectorCallbacks: Omit<InspectorCallbacks, 'snapshot' | 'selectedPartId' | 'selectedPoint' | 'tab' | 't' | 'onTabChange' | 'onClose'> = {
    onSelectPart: selectPart,
    onSelectPoint: selectPoint,
    onSetVisibility: setVisibility,
    onDeleteSurface: deleteSurface,
    onDeleteSubd: deleteSubd,
    onSetSubdDisplayLevel: setSubdDisplayLevel,
    onSetSubdLimitPreview: setSubdLimitPreview,
    onSubdivideSubdCage: subdivideSubdCage,
    onSetMaterial: setMaterial,
    onSetPoint: setPoint,
    onSetWeight: setWeight,
    onBake: bakeSurface,
    onSetSolidGroup: setSolidGroup,
    onRenameGroup: renameGroup,
    onSetGroupPivot: setGroupPivot,
    onMoveInstances: moveInstances,
    onTranslateGroup: translateGroup,
    onRotateGroup: rotateGroup,
    onScaleGroup: scaleGroup,
  };

  return (
    <div className="tim3d-root" ref={rootRef} data-inspector={inspectorOpen ? 'open' : 'closed'}>
      <style>{studioCss}</style>
      <div className="tim3d-shell">
        {visibleSnapshot ? (
          <main className="tim3d-stage" data-empty={hasContent ? 'false' : 'true'}>
            <Viewport
              key={sessionId}
              ref={viewportRef}
              snapshot={visibleSnapshot}
              selectedPartId={selection.partId}
              selectedPoint={selection.point}
              showAllCages={showAllCages}
              showIso={showIso}
              curvatureMode={curvatureMode}
              t={t}
              onSelectPart={selectPart}
              onSelectPoint={selectPoint}
              onPointCommit={pointCommit}
            />

            {hasContent ? (
              <StudioTopbar
                snapshot={visibleSnapshot}
                syncStatus={syncStatus}
                t={t}
                toolbarRef={toolbarRef}
                openMenu={openMenu}
                onMenuChange={setOpenMenu}
                busy={busy}
                exporting={exporting}
                cageLabel={cageLabel}
                cageTitle={cageTitle}
                showAllCages={showAllCages}
                showIso={showIso}
                curvatureMode={curvatureMode}
                inspectorOpen={inspectorOpen}
                onUndo={undo}
                onRedo={redo}
                onFitView={fitView}
                onView={setView}
                onToggleCages={() => setShowAllCages((on) => !on)}
                onToggleIso={() => setShowIso((on) => !on)}
                onCycleCurvature={cycleCurvature}
                onToggleInspector={() => setInspectorOpen((open) => !open)}
                onExport={exportFile}
                onExportTurnaround={exportTurnaround}
              />
            ) : null}

            {!hasContent ? (
              <EmptyState t={t} busy={demoBusy !== null || busy} busyStudy={demoBusy} onStudy={(id) => void loadDemo(id)} />
            ) : null}

            {hasContent ? <div className="tim3d-stage-hint">{t('stage.hint')}</div> : null}

            {hasContent && curvatureMode !== 'off' ? (
              <div
                className="tim3d-curvature-legend"
                role="note"
                aria-label={t('a11y.curvatureLegend')}
              >
                <div className="tim3d-curvature-legend-title">
                  {t(curvatureMode === 'gaussian' ? 'stage.curvature.legendK' : 'stage.curvature.legendH', {
                    surface: curvatureSurfaceLabel,
                  })}
                </div>
                <div className="tim3d-curvature-ramp" aria-hidden="true" />
                <div className="tim3d-curvature-legend-ends" aria-hidden="true">
                  <span>{t('stage.curvature.negative')}</span>
                  <span>{t('stage.curvature.zero')}</span>
                  <span>{t('stage.curvature.positive')}</span>
                </div>
              </div>
            ) : null}

            {toast ? (
              <div
                key={toast.id}
                className="tim3d-toast"
                data-kind={toast.kind}
                role={toast.kind === 'error' ? 'alert' : 'status'}
                aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
              >
                <span className="tim3d-toast-icon" aria-hidden="true">
                  <Icon name={toast.kind === 'error' ? 'warning' : toast.kind === 'success' ? 'check' : 'sparkle'} size={14} />
                </span>
                <span>{toast.message}</span>
              </div>
            ) : null}
          </main>
        ) : (
          <main className="tim3d-stage tim3d-stage-veil">
            <Veil t={t} error={initialError} onRetry={initialLoading ? undefined : retry} />
          </main>
        )}

        {hasContent && inspectorOpen && visibleSnapshot ? (
          <Inspector
            snapshot={visibleSnapshot}
            selectedPartId={selection.partId}
            selectedPoint={selection.point}
            tab={activeTab}
            t={t}
            onTabChange={setActiveTab}
            onClose={() => setInspectorOpen(false)}
            {...inspectorCallbacks}
          />
        ) : null}
      </div>
    </div>
  );
}

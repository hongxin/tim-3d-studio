import React from 'react';
import type { StudioSnapshot } from '../shared/contract.js';
import type { TFunction } from './format.js';
import type { ViewPreset } from './studio-renderer.js';
import type { CurvatureMode } from './curvature.js';
import { Icon, ToolButton } from './Icon.js';
import {
  brandStatusKey,
  buildExportMenu,
  VIEW_MENU_ITEMS,
  type StudioMenuId,
  type StudioSyncStatus,
} from './studio-view-model.js';

export interface StudioTopbarProps {
  snapshot: StudioSnapshot;
  syncStatus: StudioSyncStatus;
  t: TFunction;
  toolbarRef: React.RefObject<HTMLDivElement | null>;
  openMenu: StudioMenuId;
  onMenuChange(menu: StudioMenuId): void;
  busy: boolean;
  exporting: string | null;
  cageLabel: string;
  cageTitle: string;
  showAllCages: boolean;
  showIso: boolean;
  curvatureMode: CurvatureMode;
  inspectorOpen: boolean;
  onUndo(): void;
  onRedo(): void;
  onFitView(): void;
  onView(preset: ViewPreset): void;
  onToggleCages(): void;
  onToggleIso(): void;
  onCycleCurvature(): void;
  onToggleInspector(): void;
  onExport(format: string): Promise<void>;
  onExportTurnaround(): Promise<void>;
}

export function StudioTopbar({
  snapshot,
  syncStatus,
  t,
  toolbarRef,
  openMenu,
  onMenuChange,
  busy,
  exporting,
  cageLabel,
  cageTitle,
  showAllCages,
  showIso,
  curvatureMode,
  inspectorOpen,
  onUndo,
  onRedo,
  onFitView,
  onView,
  onToggleCages,
  onToggleIso,
  onCycleCurvature,
  onToggleInspector,
  onExport,
  onExportTurnaround,
}: StudioTopbarProps) {
  const { items: exportItems, hasVisibleGeometry, solidDisabledReason } = buildExportMenu(t, snapshot);
  const curvatureLabel = t(
    `toolbar.curvature.${curvatureMode === 'off' ? 'off' : curvatureMode === 'gaussian' ? 'k' : 'h'}`,
  );

  return (
    <div className="tim3d-top">
      <header className="tim3d-brand">
        <span className="tim3d-eyebrow">{t('brand.kicker')}</span>
        <h1>{snapshot.title}</h1>
        <div className="tim3d-brand-meta">
          <span className="tim3d-live" data-state={syncStatus} aria-live="polite">
            <span className="tim3d-live-dot" aria-hidden="true" />
            {t(brandStatusKey(syncStatus))}
          </span>
          <span className="tim3d-brand-sep" aria-hidden="true">/</span>
          <span className="tim3d-mono">rev {snapshot.revision}</span>
          <span className="tim3d-brand-sep" aria-hidden="true">/</span>
          <span className="tim3d-mono">{snapshot.unit}</span>
        </div>
      </header>

      <div className="tim3d-topbar" ref={toolbarRef} role="toolbar" aria-label={t('view.tab')}>
        <div className="tim3d-tool-group">
          <ToolButton
            icon="undo"
            label={t('toolbar.undo')}
            onClick={onUndo}
            disabled={!snapshot.canUndo || busy}
          />
          <ToolButton
            icon="redo"
            label={t('toolbar.redo')}
            onClick={onRedo}
            disabled={!snapshot.canRedo || busy}
          />
        </div>
        <span className="tim3d-tool-sep" aria-hidden="true" />
        <div className="tim3d-tool-group">
          <ToolButton
            icon="fit"
            label={t('toolbar.fit')}
            title={t('toolbar.fitTitle')}
            onClick={onFitView}
            disabled={!hasVisibleGeometry}
            labelAlways
          />
          <div className="tim3d-menu-wrap">
            <ToolButton
              icon="cube"
              label={t('toolbar.views')}
              onClick={() => onMenuChange(openMenu === 'view' ? null : 'view')}
              disabled={!hasVisibleGeometry}
              ariaExpanded={openMenu === 'view'}
              ariaHaspopup
            >
              <Icon name="chevron" size={11} />
            </ToolButton>
            {openMenu === 'view' ? (
              <div className="tim3d-menu" role="menu" aria-label={t('a11y.viewMenu')}>
                {VIEW_MENU_ITEMS.map((item) => (
                  <button
                    key={item.preset}
                    type="button"
                    role="menuitem"
                    className="tim3d-menu-item"
                    onClick={() => onView(item.preset)}
                  >
                    <Icon name="view" size={14} />
                    <span>{t(item.labelKey)}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <span className="tim3d-tool-sep" aria-hidden="true" />
        <div className="tim3d-tool-group">
          <ToolButton
            icon="cage"
            label={cageLabel}
            title={cageTitle}
            onClick={onToggleCages}
            active={showAllCages}
            ariaPressed={showAllCages}
          />
          <ToolButton
            icon="iso"
            label={t('toolbar.iso')}
            onClick={onToggleIso}
            active={showIso}
            ariaPressed={showIso}
          />
          <ToolButton
            icon="curvature"
            label={curvatureLabel}
            title={t('toolbar.curvature')}
            onClick={onCycleCurvature}
            active={curvatureMode !== 'off'}
            ariaPressed={curvatureMode !== 'off'}
            ariaLabel={t('toolbar.curvature')}
          />
        </div>
        <span className="tim3d-tool-sep" aria-hidden="true" />
        <div className="tim3d-menu-wrap">
          <ToolButton
            icon="export"
            label={exporting ? t('export.working') : t('toolbar.export')}
            labelAlways
            onClick={() => onMenuChange(openMenu === 'export' ? null : 'export')}
            disabled={!hasVisibleGeometry || exporting !== null}
            ariaExpanded={openMenu === 'export'}
            ariaHaspopup
          >
            <Icon name="chevron" size={11} />
          </ToolButton>
          {openMenu === 'export' ? (
            <div className="tim3d-menu tim3d-menu-export" role="menu" aria-label={t('a11y.exportMenu')}>
              <div className="tim3d-menu-heading">{t('export.title')}</div>
              {exportItems.map((item) => (
                <button
                  key={item.format}
                  type="button"
                  role="menuitem"
                  className="tim3d-menu-item"
                  disabled={Boolean(item.disabledReason) || exporting !== null}
                  title={item.disabledReason}
                  onClick={() => void onExport(item.format)}
                >
                  <Icon name={item.icon} size={14} />
                  <span>{t(item.labelKey)}</span>
                </button>
              ))}
              <button
                type="button"
                role="menuitem"
                className="tim3d-menu-item"
                disabled={!hasVisibleGeometry || exporting !== null}
                onClick={() => void onExportTurnaround()}
              >
                <Icon name="view" size={14} />
                <span>{t('export.turnaround')}</span>
              </button>
              {solidDisabledReason ? (
                <div className="tim3d-menu-note" role="note">{t('export.note.solid')}</div>
              ) : null}
            </div>
          ) : null}
        </div>
        <span className="tim3d-tool-sep" aria-hidden="true" />
        <ToolButton
          icon="inspector"
          label={t('inspector.title')}
          title={inspectorOpen ? t('toolbar.inspectorHide') : t('toolbar.inspectorShow')}
          onClick={onToggleInspector}
          active={inspectorOpen}
          ariaPressed={inspectorOpen}
        />
      </div>
    </div>
  );
}

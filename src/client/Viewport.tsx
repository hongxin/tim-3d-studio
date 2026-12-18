/** React bridge to the imperative WebGL studio renderer. */

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { StudioSnapshot } from '../shared/contract.js';
import type { Vec3 } from '../core/math.js';
import type { CurvatureMode } from './curvature.js';
import type { TFunction } from './format.js';
import { StudioRenderer, type StudioRendererCallbacks, type ViewPreset } from './studio-renderer.js';

export interface ViewportHandle {
  fitView(preset?: ViewPreset): void;
  setView(preset: ViewPreset): void;
}

interface ViewportProps {
  snapshot: StudioSnapshot;
  selectedPartId: string | null;
  selectedPoint: { i: number; j: number } | null;
  showAllCages: boolean;
  showIso: boolean;
  curvatureMode: CurvatureMode;
  t: TFunction;
  onSelectPart(partId: string | null): void;
  onSelectPoint(partId: string, i: number, j: number): void;
  onPointCommit(partId: string, i: number, j: number, point: Vec3): Promise<boolean> | boolean;
}

const Viewport = forwardRef<ViewportHandle, ViewportProps>(function Viewport(props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<StudioRenderer | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [error, setError] = useState<string | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      fitView(preset?: ViewPreset) {
        rendererRef.current?.fitView(preset);
      },
      setView(preset?: ViewPreset) {
        if (preset) rendererRef.current?.setView(preset);
      },
    }),
    [],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let renderer: StudioRenderer | null = null;
    try {
      const callbacks: StudioRendererCallbacks = {
        onSelectPart: (partId) => propsRef.current.onSelectPart(partId),
        onSelectPoint: (partId, i, j) => propsRef.current.onSelectPoint(partId, i, j),
        onPointCommit: (partId, i, j, point) => propsRef.current.onPointCommit(partId, i, j, point),
      };
      renderer = new StudioRenderer(container, callbacks);
      rendererRef.current = renderer;
      // Apply current state immediately, which also covers StrictMode remounts.
      renderer.setSnapshot(propsRef.current.snapshot);
      renderer.setSelection(propsRef.current.selectedPartId, propsRef.current.selectedPoint);
      renderer.setOverlays(
        propsRef.current.showAllCages,
        propsRef.current.showIso,
        propsRef.current.curvatureMode,
      );
      setError(null);
    } catch (cause) {
      rendererRef.current = null;
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    return () => {
      rendererRef.current = null;
      renderer?.dispose();
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setSnapshot(props.snapshot);
  }, [props.snapshot]);

  useEffect(() => {
    rendererRef.current?.setSelection(props.selectedPartId, props.selectedPoint);
  }, [props.selectedPartId, props.selectedPoint]);

  useEffect(() => {
    rendererRef.current?.setOverlays(props.showAllCages, props.showIso, props.curvatureMode);
  }, [props.showAllCages, props.showIso, props.curvatureMode]);

  return (
    <div className="tim3d-viewport" ref={containerRef} role="region" aria-label={props.t('a11y.viewport')} data-webgl-error={error ? 'true' : 'false'}>
      {error ? (
        <div className="tim3d-webgl-error" role="alert">
          {props.t('stage.webgl')}
        </div>
      ) : null}
    </div>
  );
});

export default Viewport;

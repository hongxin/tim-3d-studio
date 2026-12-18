/**
 * WebGL studio viewport.
 *
 * Responsibilities kept outside React:
 *  - PBR rendering of Sculta solids + tessellated NURBS surfaces with a shared
 *    camera, light rig and shadow floor;
 *  - exact overlay objects (control net, handles, isoparametric lines);
 *  - curvature vertex-color shading;
 *  - raycast picking and live control-point dragging, including a local
 *    preview tessellation via the same ZJU NURBS kernel used by the host.
 *
 * React owns semantics (which object is selected, action dispatch); this class
 * owns only display geometry, camera and pointer interaction.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { MeshView, RenderMaterial, StudioSnapshot, SurfaceView } from '../shared/contract.js';
import { cloneSurface, tessellateSurface, type NurbsSurface } from '../core/nurbs/surface.js';
import { displayToModel, modelToDisplay, normalize, type Vec3 } from '../core/math.js';
import { linearToHex } from '../core/color.js';
import { unitToMeters } from '../core/document.js';
import { buildCurvatureColors, type CurvatureMode } from './curvature.js';
import { horizontalFovFromVertical, verticalFovFromHorizontal } from './camera-projection.js';

export type ViewPreset = 'iso' | 'front' | 'top' | 'right' | 'back' | 'left';

export interface StudioRendererCallbacks {
  onSelectPart(partId: string | null): void;
  onSelectPoint(partId: string, i: number, j: number): void;
  /** Return false (or reject) to roll the local preview back to the last server state. */
  onPointCommit(partId: string, i: number, j: number, pointModel: Vec3): Promise<boolean> | boolean;
}

interface MeshRuntime {
  view: MeshView;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  baseMaterial: THREE.MeshStandardMaterial;
  curvatureMaterial: THREE.MeshStandardMaterial;
  colorK?: THREE.Float32BufferAttribute;
  colorH?: THREE.Float32BufferAttribute;
}

interface PartRuntime {
  partId: string;
  kind: MeshView['source'];
  surface?: SurfaceView;
  meshes: MeshRuntime[];
}

interface IsoRuntime {
  partId: string;
  object: THREE.LineSegments;
}

interface CageRuntime {
  partId: string;
  rows: number;
  cols: number;
  group: THREE.Group;
  lines: THREE.LineSegments;
  points: THREE.InstancedMesh;
  halo: THREE.InstancedMesh;
  highlight: THREE.Mesh;
  display: THREE.Vector3[];
  radius: number;
}

interface DragState {
  pointerId: number;
  partId: string;
  surfaceId: string;
  view: SurfaceView;
  i: number;
  j: number;
  cage: CageRuntime;
  record: MeshRuntime;
  isoBefore: boolean;
  unitScale: number;
  plane: THREE.Plane;
  offset: THREE.Vector3;
  draft: NurbsSurface;
  originalSurface: NurbsSurface;
  originalModelPoint: Vec3;
  currentModelPoint: Vec3;
  snapshotAtStart: StudioSnapshot;
  generation: number;
  changed: boolean;
  pendingNdc: THREE.Vector2 | null;
  raf: number | null;
}

interface ClickStart {
  x: number;
  y: number;
  pointerId: number;
  button: number;
  time: number;
}

const VIEW_DIRECTIONS: Record<ViewPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(1, 0.82, 1.15).normalize(),
  front: new THREE.Vector3(0, 0.0, 1).normalize(),
  back: new THREE.Vector3(0, 0.0, -1).normalize(),
  right: new THREE.Vector3(1, 0.0, 0).normalize(),
  left: new THREE.Vector3(-1, 0.0, 0).normalize(),
  top: new THREE.Vector3(0, 1, 0.0001).normalize(),
};

const ACCENT = '#FF8A5B';
const ACCENT_COLOR = new THREE.Color(ACCENT);

function decodeTyped<T extends Float32Array | Uint32Array>(
  base64: string,
  ArrayType: new (buffer: ArrayBuffer) => T,
): T {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new ArrayType(bytes.buffer);
}

function linearColor(linear: readonly number[]): string {
  return linearToHex(linear[0] ?? 0.8, linear[1] ?? 0.8, linear[2] ?? 0.8);
}

function niceStep(x: number): number {
  if (!Number.isFinite(x) || x <= 0) return 1;
  const exp = Math.floor(Math.log10(x));
  const f = x / 10 ** exp;
  const nice = f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10;
  return nice * 10 ** exp;
}

function makeBaseMaterial(material: RenderMaterial): THREE.MeshStandardMaterial {
  const linear = material.color;
  const alpha = Math.min(1, Math.max(0, linear[3] ?? 1));
  const out = new THREE.MeshStandardMaterial({
    color: new THREE.Color(linearColor(linear)),
    metalness: material.metallic,
    roughness: material.roughness,
    transparent: alpha < 0.999 || material.alphaMode === 'BLEND',
    opacity: alpha,
    depthWrite: alpha >= 0.999,
    side: material.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    envMapIntensity: 0.58,
    toneMapped: true,
  });
  out.name = material.name ?? 'tim3d_material';
  return out;
}

function makeCurvatureMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.08,
    roughness: 0.48,
    side: THREE.DoubleSide,
    envMapIntensity: 0.85,
    toneMapped: true,
  });
}

export class StudioRenderer {
  private readonly container: HTMLElement;
  private callbacks: StudioRendererCallbacks;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private readonly modelRoot = new THREE.Group();
  private readonly isoRoot = new THREE.Group();
  private readonly cageRoot = new THREE.Group();
  private readonly parts = new Map<string, PartRuntime>();
  private readonly isoByPart = new Map<string, IsoRuntime>();
  private readonly cages = new Map<string, CageRuntime>();
  private pickMeshes: THREE.Mesh[] = [];

  private readonly isoMaterial: THREE.LineBasicMaterial;
  private readonly cageLineMaterial: THREE.LineBasicMaterial;
  private readonly cageHaloMaterial: THREE.MeshBasicMaterial;
  private readonly cagePointMaterial: THREE.MeshBasicMaterial;
  private readonly cageHighlightMaterial: THREE.MeshBasicMaterial;
  private readonly sphereGeometry = new THREE.SphereGeometry(1, 12, 8);

  private readonly shadowMaterial: THREE.ShadowMaterial;
  private readonly shadowPlane: THREE.Mesh;
  private readonly gridMaterial: THREE.ShaderMaterial;
  private readonly gridPlane: THREE.Mesh;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly pmrem: THREE.PMREMGenerator | null = null;
  private readonly environmentTexture: THREE.Texture | null = null;

  private snapshot: StudioSnapshot | null = null;
  private selectedPartId: string | null = null;
  private selectedPoint: { i: number; j: number } | null = null;
  private showAllCages = false;
  private showIso = true;
  private curvatureMode: CurvatureMode = 'off';

  private unitScale = 1;
  private readonly contentCenter = new THREE.Vector3();
  private sceneRadius = 1;
  private hasContent = false;
  private autoFitPending = true;
  private lastSessionId: string | null = null;
  private drag: DragState | null = null;
  private clickStart: ClickStart | null = null;
  private dragGeneration = 0;
  private hoverAt = 0;

  private resizeObserver: ResizeObserver | null = null;
  private horizontalFovDeg: number | null = null;
  private themeObserver: MutationObserver | null = null;
  private themeRaf: number | null = null;
  private frameRaf: number | null = null;
  private themeColor = new THREE.Color('#1f2328');
  private disposed = false;

  private readonly resize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;
    const aspect = width / height;
    // The inspector is a docked side panel: opening it changes the viewport's
    // aspect ratio without changing the user's chosen zoom or target. Keep the
    // horizontal field of view fixed so a model fitted across the wide stage
    // stays fully framed when the inspector narrows it. Only the vertical FOV
    // adapts to the new aspect.
    if (this.horizontalFovDeg === null) {
      this.horizontalFovDeg = horizontalFovFromVertical(this.camera.fov, aspect);
    } else if (Math.abs(this.camera.aspect - aspect) > 1e-6) {
      this.camera.fov = THREE.MathUtils.clamp(verticalFovFromHorizontal(this.horizontalFovDeg, aspect), 10, 85);
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  };

  private readonly requestRender = (): void => {
    if (this.disposed || this.frameRaf !== null) return;
    this.frameRaf = requestAnimationFrame(() => {
      this.frameRaf = null;
      if (this.disposed) return;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
  };

  constructor(container: HTMLElement, callbacks: StudioRendererCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.01, 1000);
    this.camera.position.copy(VIEW_DIRECTIONS.iso).multiplyScalar(2.2);
    this.camera.up.set(0, 1, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'tim3d-webgl';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.tabIndex = -1;
    this.canvas.style.touchAction = 'none';
    this.container.appendChild(this.canvas);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.9;
    this.controls.target.set(0, 0, 0);
    this.controls.addEventListener('change', () => {
      this.updateClipping();
      this.requestRender();
    });

    // Studio-grade indirect light. The environment is used only for reflections;
    // the CSS background remains visible through the transparent canvas.
    let env: RoomEnvironment | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      env = new RoomEnvironment();
      this.environmentTexture = pmrem.fromScene(env, 0.04).texture;
      this.scene.environment = this.environmentTexture;
      this.scene.environmentIntensity = 0.42;
      this.pmrem = pmrem;
    } catch {
      // Rendering still works with direct lights if procedural env creation fails.
    } finally {
      try {
        env?.dispose();
      } catch {
        // Ignore disposal failures on partially created environment scenes.
      }
    }

    this.isoMaterial = new THREE.LineBasicMaterial({
      transparent: true,
      opacity: 0.24,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.cageLineMaterial = new THREE.LineBasicMaterial({
      transparent: true,
      opacity: 0.42,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.cageHaloMaterial = new THREE.MeshBasicMaterial({
      color: 0x0a0c10,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.cagePointMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.cageHighlightMaterial = new THREE.MeshBasicMaterial({
      color: ACCENT_COLOR,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.modelRoot.name = 'tim3d-models';
    this.isoRoot.name = 'tim3d-isocurves';
    this.cageRoot.name = 'tim3d-cages';
    this.isoRoot.renderOrder = 2;
    this.cageRoot.renderOrder = 8;
    this.scene.add(this.modelRoot, this.isoRoot, this.cageRoot);

    this.keyLight = new THREE.DirectionalLight(0xfff4e6, 1.35);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0002;
    this.keyLight.shadow.normalBias = 0.004;
    this.keyLight.shadow.radius = 4;
    this.fillLight = new THREE.DirectionalLight(0xcfe0ff, 0.26);
    this.rimLight = new THREE.DirectionalLight(0xffffff, 0.4);
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x23262b, 0.11);
    this.scene.add(this.keyLight, this.keyLight.target, this.fillLight, this.rimLight, this.hemiLight);

    this.shadowMaterial = new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.2, transparent: true, depthWrite: false });
    this.shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.shadowMaterial);
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.receiveShadow = true;
    this.shadowPlane.renderOrder = 0;
    this.scene.add(this.shadowPlane);

    this.gridMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color('#78808a') },
        uMinor: { value: 0.1 },
        uMajor: { value: 0.5 },
        uFade: { value: 8 },
        uFadeCenter: { value: new THREE.Vector2(0, 0) },
        uOpacity: { value: 1 },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorldPosition = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPosition;
        uniform vec3 uColor;
        uniform float uMinor;
        uniform float uMajor;
        uniform float uFade;
        uniform float uOpacity;
        uniform vec2 uFadeCenter;
        float gridLine(vec2 coord) {
          vec2 grid = abs(fract(coord - 0.5) - 0.5) / max(fwidth(coord), vec2(1e-6));
          return 1.0 - min(min(grid.x, grid.y), 1.0);
        }
        void main() {
          vec2 p = vWorldPosition.xz;
          float minor = gridLine(p / max(uMinor, 1e-8));
          float major = gridLine(p / max(uMajor, 1e-8));
          float fade = 1.0 - smoothstep(uFade * 0.22, uFade, distance(p, uFadeCenter));
          float alpha = (minor * 0.1 + major * 0.3) * fade * uOpacity;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.gridPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.gridMaterial);
    this.gridPlane.rotation.x = -Math.PI / 2;
    this.gridPlane.renderOrder = 1;
    this.gridPlane.frustumCulled = false;
    this.scene.add(this.gridPlane);

    this.canvas.addEventListener('pointerdown', this.onPointerDown, { capture: true });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerCancel);
    window.addEventListener('keydown', this.onWindowKeyDown);

    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(this.container);
    this.themeObserver = new MutationObserver(() => this.scheduleThemeRefresh());
    try {
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
      if (document.body) this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    } catch {
      // MutationObserver is an enhancement, not required for rendering.
    }

    this.refreshThemeColors();
    this.resize();
    this.requestRender();
  }

  setCallbacks(callbacks: StudioRendererCallbacks): void {
    this.callbacks = callbacks;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.frameRaf !== null) cancelAnimationFrame(this.frameRaf);
    if (this.themeRaf !== null) cancelAnimationFrame(this.themeRaf);
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown, { capture: true } as EventListenerOptions);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('pointercancel', this.onWindowPointerCancel);
    window.removeEventListener('keydown', this.onWindowKeyDown);
    this.cancelDragInternal();
    this.controls.dispose();
    this.clearModel();
    this.clearCages();
    this.clearIso();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && mesh.geometry !== this.sphereGeometry) {
        // Shared scene resources are disposed below; this traversal is a fallback
        // for anything created by future additions.
      }
    });
    this.gridPlane.geometry.dispose();
    this.gridMaterial.dispose();
    this.shadowPlane.geometry.dispose();
    this.shadowMaterial.dispose();
    this.isoMaterial.dispose();
    this.cageLineMaterial.dispose();
    this.cageHaloMaterial.dispose();
    this.cagePointMaterial.dispose();
    this.cageHighlightMaterial.dispose();
    this.sphereGeometry.dispose();
    this.environmentTexture?.dispose();
    this.pmrem?.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  setSnapshot(snapshot: StudioSnapshot): void {
    if (this.drag) this.cancelDragInternal();
    const wasEmpty = !this.hasContent;
    const sessionChanged = this.lastSessionId !== null && this.lastSessionId !== snapshot.sessionId;
    if (sessionChanged) {
      this.selectedPartId = null;
      this.selectedPoint = null;
      this.autoFitPending = true;
    }
    this.lastSessionId = snapshot.sessionId;
    this.snapshot = snapshot;
    this.unitScale = unitToMeters(snapshot.unit);
    this.rebuildModel();
    this.rebuildCages();
    this.syncCurvature();
    this.syncSelectionHighlight();
    this.updateIsoVisibility();
    if (!this.hasContent) this.autoFitPending = true;
    else if (wasEmpty || sessionChanged) this.autoFitPending = true;
    if (this.hasContent && this.autoFitPending) {
      this.autoFitPending = false;
      this.frameScene(VIEW_DIRECTIONS.iso.clone());
    }
    this.requestRender();
  }

  setSelection(partId: string | null, point: { i: number; j: number } | null): void {
    if (this.drag) {
      // Selection state updates arrive asynchronously from React. During a drag,
      // geometry and highlight are driven locally, so avoid snapping the handle
      // back to a stale server-side selection.
      this.selectedPartId = partId;
      this.selectedPoint = point;
      return;
    }
    const partChanged = this.selectedPartId !== partId;
    const pointChanged =
      (this.selectedPoint?.i ?? null) !== (point?.i ?? null) ||
      (this.selectedPoint?.j ?? null) !== (point?.j ?? null);
    this.selectedPartId = partId;
    this.selectedPoint = point;
    if (partChanged) {
      this.rebuildCages();
      this.syncCurvature();
    }
    if (partChanged || pointChanged) {
      this.refreshCageSelectionColors();
      this.updateCageHighlights();
    }
    this.syncSelectionHighlight();
    this.requestRender();
  }

  setOverlays(showAllCages: boolean, showIso: boolean, curvatureMode: CurvatureMode): void {
    const cagesChanged = this.showAllCages !== showAllCages;
    const isoChanged = this.showIso !== showIso;
    const curvatureChanged = this.curvatureMode !== curvatureMode;
    this.showAllCages = showAllCages;
    this.showIso = showIso;
    this.curvatureMode = curvatureMode;
    if (cagesChanged) this.rebuildCages();
    if (isoChanged) this.updateIsoVisibility();
    if (curvatureChanged) this.syncCurvature();
    this.requestRender();
  }

  fitView(preset?: ViewPreset): void {
    if (!this.hasContent) return;
    const direction = preset
      ? VIEW_DIRECTIONS[preset].clone()
      : this.camera.position.clone().sub(this.controls.target).normalize();
    this.frameScene(direction);
  }

  /** Change viewing direction while preserving the current target and zoom. */
  setView(preset: ViewPreset): void {
    if (!this.hasContent) return;
    const direction = VIEW_DIRECTIONS[preset] ?? VIEW_DIRECTIONS.iso;
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.camera.position.copy(this.controls.target).add(direction.clone().multiplyScalar(Math.max(distance, 1e-4)));
    this.camera.up.set(0, 1, 0);
    this.updateClipping();
    this.controls.update();
    this.requestRender();
  }

  private frameScene(direction: THREE.Vector3): void {
    const safeDirection = direction.lengthSq() > 1e-12 ? direction.clone().normalize() : VIEW_DIRECTIONS.iso.clone();
    const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(0.2, this.camera.aspect));
    const fitFov = Math.max(0.1, Math.min(verticalFov, horizontalFov));
    const distance = (this.sceneRadius / Math.sin(fitFov / 2)) * 1.14;
    this.controls.target.copy(this.contentCenter);
    this.camera.position.copy(this.contentCenter).add(safeDirection.multiplyScalar(Math.max(distance, this.sceneRadius * 1.2, 0.02)));
    this.camera.up.set(0, 1, 0);
    this.updateClipping();
    this.controls.update();
    this.requestRender();
  }

  private updateClipping(): void {
    const distance = this.camera.position.distanceTo(this.controls.target);
    const radius = Math.max(this.sceneRadius, 1e-4);
    this.camera.near = Math.max(1e-4, Math.min(radius * 0.002, distance * 0.001));
    this.camera.far = Math.max(1, radius * 60, distance + radius * 30);
    this.camera.updateProjectionMatrix();
  }

  private rebuildModel(): void {
    const snapshot = this.snapshot;
    if (!snapshot) return;
    this.clearModel();
    this.clearIso();
    const groups = new Map<string, { group: THREE.Group; kind: MeshView['source']; surface?: SurfaceView }>();
    const all = new THREE.Box3();
    const surfaceById = new Map(snapshot.surfaces.map((s) => [s.id, s]));

    for (const view of snapshot.meshes) {
      const positions = decodeTyped(view.positions, Float32Array);
      const normals = decodeTyped(view.normals, Float32Array);
      const indices = decodeTyped(view.indices, Uint32Array);
      if (positions.length === 0 || indices.length === 0) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      if (geometry.boundingBox) all.union(geometry.boundingBox);

      const baseMaterial = makeBaseMaterial(view.material);
      const curvatureMaterial = makeCurvatureMaterial();
      const rec: MeshRuntime = {
        view,
        mesh: new THREE.Mesh(geometry, baseMaterial),
        geometry,
        baseMaterial,
        curvatureMaterial,
      };
      if (view.source === 'nurbs') {
        const surfaceId = view.partId.startsWith('nurbs:') ? view.partId.slice('nurbs:'.length) : '';
        const surface = surfaceById.get(surfaceId);
        if (surface) {
          const k = view.curvatureK ? decodeTyped(view.curvatureK, Float32Array) : null;
          const h = view.curvatureH ? decodeTyped(view.curvatureH, Float32Array) : null;
          if (k && h) {
            rec.colorK = new THREE.Float32BufferAttribute(buildCurvatureColors(k, surface.quality.gaussian.maxAbs), 3);
            rec.colorH = new THREE.Float32BufferAttribute(buildCurvatureColors(h, surface.quality.meanCurvature.maxAbs), 3);
            geometry.setAttribute('curvK', rec.colorK);
            geometry.setAttribute('curvH', rec.colorH);
          }
        }
      }
      rec.mesh.castShadow = true;
      rec.mesh.receiveShadow = false;
      rec.mesh.name = view.partName;
      rec.mesh.userData.partId = view.partId;
      rec.mesh.userData.source = view.source;

      let entry = groups.get(view.partId);
      if (!entry) {
        const surface = view.partId.startsWith('nurbs:')
          ? surfaceById.get(view.partId.slice('nurbs:'.length))
          : undefined;
        entry = {
          group: new THREE.Group(),
          kind: view.source,
          ...(surface ? { surface } : {}),
        };
        entry.group.name = view.partId;
        groups.set(view.partId, entry);
      }
      entry.group.add(rec.mesh);
      const runtime = this.parts.get(view.partId) ?? {
        partId: view.partId,
        kind: view.source,
        meshes: [],
        ...(entry.surface ? { surface: entry.surface } : {}),
      };
      runtime.meshes.push(rec);
      this.parts.set(view.partId, runtime);
      this.pickMeshes.push(rec.mesh);
    }

    for (const [partId, entry] of groups) {
      this.modelRoot.add(entry.group);
      void partId;
    }

    // Isoparametric overlays, one LineSegments per NURBS surface.
    for (const surface of snapshot.surfaces) {
      if (!surface.visible) continue;
      const iso = snapshot.isoLines[surface.id];
      if (!iso) continue;
      const positions = decodeTyped(iso.positions, Float32Array);
      if (positions.length === 0) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.computeBoundingSphere();
      const object = new THREE.LineSegments(geometry, this.isoMaterial);
      object.userData.partId = `nurbs:${surface.id}`;
      object.renderOrder = 2;
      object.frustumCulled = false;
      object.visible = this.showIso;
      this.isoRoot.add(object);
      this.isoByPart.set(`nurbs:${surface.id}`, { partId: `nurbs:${surface.id}`, object });
    }

    this.hasContent = !all.isEmpty();
    if (this.hasContent) {
      all.getCenter(this.contentCenter);
      const size = all.getSize(new THREE.Vector3());
      this.sceneRadius = Math.max(0.01, size.length() * 0.5);
      this.updateSceneEnvironment(all);
      this.controls.minDistance = Math.max(this.sceneRadius * 0.08, 1e-4);
      this.controls.maxDistance = Math.max(this.sceneRadius * 40, 20);
      this.updateClipping();
    } else {
      this.contentCenter.set(0, 0, 0);
      this.sceneRadius = 1;
      this.updateSceneEnvironment(null);
    }
    this.refreshThemeColors();
  }

  private updateSceneEnvironment(bounds: THREE.Box3 | null): void {
    if (bounds) {
      const center = this.contentCenter;
      const r = this.sceneRadius;
      const groundY = bounds.min.y;
      this.keyLight.position.set(center.x + r * 2.6, groundY + r * 4.4, center.z + r * 2.2);
      this.keyLight.target.position.copy(center);
      this.keyLight.target.updateMatrixWorld();
      this.keyLight.shadow.camera.left = -r * 2.5;
      this.keyLight.shadow.camera.right = r * 2.5;
      this.keyLight.shadow.camera.top = r * 2.5;
      this.keyLight.shadow.camera.bottom = -r * 2.5;
      this.keyLight.shadow.camera.near = Math.max(0.01, r * 0.2);
      this.keyLight.shadow.camera.far = r * 14;
      this.keyLight.shadow.camera.updateProjectionMatrix();
      this.fillLight.position.set(center.x - r * 4, center.y + r * 2.2, center.z - r * 3);
      this.rimLight.position.set(center.x - r * 2.4, center.y + r * 3.2, center.z + r * 3.4);

      const minor = niceStep(Math.max(r / 6, 1e-6));
      const major = minor * 5;
      const fade = Math.max(r * 5.5, minor * 16);
      this.gridMaterial.uniforms.uMinor!.value = minor;
      this.gridMaterial.uniforms.uMajor!.value = major;
      this.gridMaterial.uniforms.uFade!.value = fade;
      this.gridMaterial.uniforms.uFadeCenter!.value.set(center.x, center.z);
      const gridY = groundY + Math.max(r * 0.0006, 1e-5);
      this.gridPlane.position.set(center.x, gridY, center.z);
      this.gridPlane.scale.set(fade * 3, fade * 3, 1);
      this.shadowPlane.position.set(center.x, groundY, center.z);
      this.shadowPlane.scale.set(fade * 3, fade * 3, 1);
      this.gridPlane.visible = true;
      this.shadowPlane.visible = true;
    } else {
      this.keyLight.position.set(4, 7, 5);
      this.keyLight.target.position.set(0, 0, 0);
      this.keyLight.target.updateMatrixWorld();
      this.fillLight.position.set(-5, 3, -4);
      this.rimLight.position.set(-3, 4, 5);
      this.gridMaterial.uniforms.uMinor!.value = 0.1;
      this.gridMaterial.uniforms.uMajor!.value = 0.5;
      this.gridMaterial.uniforms.uFade!.value = 2.4;
      this.gridMaterial.uniforms.uFadeCenter!.value.set(0, 0);
      this.gridPlane.position.set(0, 0, 0);
      this.gridPlane.scale.set(8, 8, 1);
      this.shadowPlane.position.set(0, 0, 0);
      this.shadowPlane.scale.set(8, 8, 1);
      this.controls.minDistance = 0.01;
      this.controls.maxDistance = 100;
    }
  }

  private clearModel(): void {
    for (const part of this.parts.values()) {
      for (const rec of part.meshes) {
        rec.geometry.dispose();
        rec.baseMaterial.dispose();
        rec.curvatureMaterial.dispose();
      }
    }
    this.parts.clear();
    this.pickMeshes = [];
    this.modelRoot.clear();
  }

  private clearIso(): void {
    for (const iso of this.isoByPart.values()) {
      iso.object.geometry.dispose();
    }
    this.isoByPart.clear();
    this.isoRoot.clear();
  }

  private clearCages(): void {
    for (const cage of this.cages.values()) {
      cage.lines.geometry.dispose();
      // Instanced instances share sphereGeometry; only their matrices/colors
      // are owned here. The selected highlight mesh shares it too.
    }
    this.cages.clear();
    this.cageRoot.clear();
  }

  private updateIsoVisibility(): void {
    for (const [partId, iso] of this.isoByPart) {
      iso.object.visible = this.showIso && !(this.drag && this.drag.partId === partId);
    }
  }

  private rebuildCages(): void {
    this.clearCages();
    const snapshot = this.snapshot;
    if (!snapshot) return;
    const surfaces = snapshot.surfaces.filter(
      (surface) => surface.visible && (this.showAllCages || `nurbs:${surface.id}` === this.selectedPartId),
    );
    for (const surface of surfaces) {
      const partId = `nurbs:${surface.id}`;
      const cage = this.createCage(surface, partId);
      this.cages.set(partId, cage);
      this.cageRoot.add(cage.group);
    }
    this.refreshCageSelectionColors();
    this.updateCageHighlights();
  }

  private createCage(surface: SurfaceView, partId: string): CageRuntime {
    const rows = surface.surface.controlPoints.length;
    const cols = surface.surface.controlPoints[0]!.length;
    const group = new THREE.Group();
    group.name = `cage:${partId}`;
    group.renderOrder = 8;

    const linePositions = this.cageLinePositions(surface.surface);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const lines = new THREE.LineSegments(lineGeometry, this.cageLineMaterial);
    lines.renderOrder = 8;
    lines.frustumCulled = false;
    group.add(lines);

    const radius = Math.max(this.sceneRadius * 0.0075, 0.0005);
    const count = rows * cols;
    const halo = new THREE.InstancedMesh(this.sphereGeometry, this.cageHaloMaterial, count);
    const points = new THREE.InstancedMesh(this.sphereGeometry, this.cagePointMaterial, count);
    halo.renderOrder = 9;
    points.renderOrder = 10;
    halo.frustumCulled = false;
    points.frustumCulled = false;
    group.add(halo, points);

    const highlight = new THREE.Mesh(this.sphereGeometry, this.cageHighlightMaterial);
    highlight.renderOrder = 11;
    highlight.frustumCulled = false;
    highlight.visible = false;
    group.add(highlight);

    const display = this.displayControlPoints(surface.surface);
    const cage: CageRuntime = { partId, rows, cols, group, lines, points, halo, highlight, display, radius };
    this.updateCageInstances(cage, radius);
    return cage;
  }

  private displayControlPoints(surface: NurbsSurface): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (const row of surface.controlPoints) {
      for (const p of row) {
        const d = modelToDisplay(p, this.unitScale);
        out.push(new THREE.Vector3(d[0], d[1], d[2]));
      }
    }
    return out;
  }

  private cageLinePositions(surface: NurbsSurface): Float32Array {
    const rows = surface.controlPoints.length;
    const cols = surface.controlPoints[0]!.length;
    const display = this.displayControlPoints(surface);
    const out: number[] = [];
    const at = (i: number, j: number): THREE.Vector3 => display[i * cols + j]!;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = at(i, j);
        const b = at(i, j + 1);
        out.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    for (let j = 0; j < cols; j++) {
      for (let i = 0; i < rows - 1; i++) {
        const a = at(i, j);
        const b = at(i + 1, j);
        out.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    return new Float32Array(out);
  }

  private updateCageInstances(cage: CageRuntime, radius = cage.radius): void {
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    for (let idx = 0; idx < cage.display.length; idx++) {
      const p = cage.display[idx]!;
      scale.setScalar(radius);
      matrix.compose(p, new THREE.Quaternion(), scale);
      cage.points.setMatrixAt(idx, matrix);
      scale.setScalar(radius * 1.5);
      matrix.compose(p, new THREE.Quaternion(), scale);
      cage.halo.setMatrixAt(idx, matrix);
    }
    cage.points.instanceMatrix.needsUpdate = true;
    cage.halo.instanceMatrix.needsUpdate = true;
    cage.points.computeBoundingSphere();
    cage.halo.computeBoundingSphere();
  }

  private refreshCageSelectionColors(): void {
    for (const cage of this.cages.values()) {
      const selectPart = cage.partId === this.selectedPartId && Boolean(this.selectedPoint);
      for (let idx = 0; idx < cage.display.length; idx++) {
        const i = Math.floor(idx / cage.cols);
        const j = idx % cage.cols;
        const selected = selectPart && this.selectedPoint!.i === i && this.selectedPoint!.j === j;
        cage.points.setColorAt(idx, selected ? ACCENT_COLOR : this.themeColor);
      }
      if (cage.points.instanceColor) cage.points.instanceColor.needsUpdate = true;
    }
  }

  private updateCageHighlights(): void {
    for (const cage of this.cages.values()) {
      const selectPart = cage.partId === this.selectedPartId && Boolean(this.selectedPoint);
      if (!selectPart) {
        cage.highlight.visible = false;
        continue;
      }
      const idx = this.selectedPoint!.i * cage.cols + this.selectedPoint!.j;
      if (idx < 0 || idx >= cage.display.length) {
        cage.highlight.visible = false;
        continue;
      }
      const p = cage.display[idx]!;
      cage.highlight.position.copy(p);
      cage.highlight.scale.setScalar(cage.radius * 1.85);
      cage.highlight.visible = true;
    }
  }

  private updateCageFromSurface(cage: CageRuntime, surface: NurbsSurface): void {
    const display = this.displayControlPoints(surface);
    cage.display = display;
    const linePositions = this.cageLinePositions(surface);
    cage.lines.geometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    cage.lines.geometry.computeBoundingSphere();
    this.updateCageInstances(cage, cage.radius);
    this.updateCageHighlights();
  }

  private syncCurvature(): void {
    const selectedNurbs = this.selectedPartId && this.selectedPartId.startsWith('nurbs:') && this.parts.has(this.selectedPartId);
    for (const [partId, part] of this.parts) {
      if (part.kind !== 'nurbs') continue;
      const active = this.curvatureMode !== 'off' && (!selectedNurbs || partId === this.selectedPartId);
      for (const rec of part.meshes) {
        if (active && rec.colorK && rec.colorH) {
          if (this.curvatureMode === 'gaussian') {
            rec.geometry.setAttribute('color', rec.colorK);
          } else {
            rec.geometry.setAttribute('color', rec.colorH);
          }
          rec.geometry.setAttribute('curvK', rec.colorK);
          rec.geometry.setAttribute('curvH', rec.colorH);
          rec.mesh.material = rec.curvatureMaterial;
        } else {
          rec.mesh.material = rec.baseMaterial;
        }
      }
    }
  }

  private syncSelectionHighlight(): void {
    this.modelRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const partId = mesh.userData.partId as string | undefined;
      const selected = partId !== undefined && partId === this.selectedPartId;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        const standard = material as THREE.MeshStandardMaterial;
        if (!standard.isMeshStandardMaterial) continue;
        if (selected) {
          standard.emissive.copy(ACCENT_COLOR).multiplyScalar(0.5);
          standard.emissiveIntensity = 0.24;
        } else {
          standard.emissive.setRGB(0, 0, 0);
          standard.emissiveIntensity = 0;
        }
      }
    });
    for (const part of this.parts.values()) {
      for (const rec of part.meshes) {
        const selected = part.partId === this.selectedPartId;
        for (const material of [rec.baseMaterial, rec.curvatureMaterial]) {
          if (selected) {
            material.emissive.copy(ACCENT_COLOR).multiplyScalar(0.5);
            material.emissiveIntensity = 0.24;
          } else {
            material.emissive.setRGB(0, 0, 0);
            material.emissiveIntensity = 0;
          }
        }
      }
    }
  }

  private refreshThemeColors(): void {
    const styles = getComputedStyle(this.container);
    const text = styles.color || '#1f2328';
    try {
      this.themeColor.set(text);
    } catch {
      this.themeColor.set('#1f2328');
    }
    this.isoMaterial.color.copy(this.themeColor);
    this.cageLineMaterial.color.copy(this.themeColor);
    this.gridMaterial.uniforms.uColor!.value.copy(this.themeColor);
    // On a dark theme the label is light; use a slightly stronger grid. On a
    // light theme the label is dark; keep it quiet.
    const darkTheme = this.themeColor.r * 0.2126 + this.themeColor.g * 0.7152 + this.themeColor.b * 0.0722 < 0.5;
    this.gridMaterial.uniforms.uOpacity!.value = (darkTheme ? 0.86 : 0.62) * (this.hasContent ? 1 : 0.52);
    this.isoMaterial.opacity = darkTheme ? 0.28 : 0.22;
    this.cageLineMaterial.opacity = darkTheme ? 0.46 : 0.4;
    for (const cage of this.cages.values()) {
      for (let idx = 0; idx < cage.display.length; idx++) {
        const i = Math.floor(idx / cage.cols);
        const j = idx % cage.cols;
        const selected = cage.partId === this.selectedPartId && this.selectedPoint?.i === i && this.selectedPoint?.j === j;
        cage.points.setColorAt(idx, selected ? ACCENT_COLOR : this.themeColor);
      }
      if (cage.points.instanceColor) cage.points.instanceColor.needsUpdate = true;
    }
    this.requestRender();
  }

  private scheduleThemeRefresh(): void {
    if (this.themeRaf !== null) return;
    this.themeRaf = requestAnimationFrame(() => {
      this.themeRaf = null;
      if (!this.disposed) this.refreshThemeColors();
    });
  }

  private setPointerFromEvent(event: PointerEvent): boolean {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return true;
  }

  private pickHandle(event: PointerEvent): { partId: string; i: number; j: number } | null {
    if (!this.setPointerFromEvent(event)) return null;
    let nearest: { distance: number; partId: string; i: number; j: number } | null = null;
    const meshHits = this.raycaster.intersectObjects(this.pickMeshes, false);
    const nearestMesh = meshHits.length > 0 ? meshHits[0]!.distance : Infinity;
    for (const cage of this.cages.values()) {
      const hits = this.raycaster.intersectObject(cage.points, false);
      for (const hit of hits) {
        if (hit.instanceId === undefined) continue;
        // Handles are depth-tested against the surface in the renderer; picking
        // must use the same rule or a hidden back-facing point could be grabbed.
        if (hit.distance > nearestMesh + cage.radius * 2.2) continue;
        if (!nearest || hit.distance < nearest.distance) {
          nearest = {
            distance: hit.distance,
            partId: cage.partId,
            i: Math.floor(hit.instanceId / cage.cols),
            j: hit.instanceId % cage.cols,
          };
        }
      }
    }
    return nearest ? { partId: nearest.partId, i: nearest.i, j: nearest.j } : null;
  }

  private pickPart(event: PointerEvent): string | null {
    if (!this.setPointerFromEvent(event)) return null;
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
    for (const hit of hits) {
      const partId = hit.object.userData.partId as string | undefined;
      if (partId) return partId;
    }
    return null;
  }

  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault();
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    this.clickStart = null;
    const hit = this.pickHandle(event);
    if (hit) {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onSelectPoint(hit.partId, hit.i, hit.j);
      if (this.selectedPartId !== hit.partId) {
        // First click selects the surface and reveals its handles. A subsequent
        // drag starts immediately on the selected part.
        return;
      }
      const cage = this.cages.get(hit.partId);
      const part = this.parts.get(hit.partId);
      const surfaceView = part?.surface;
      const record = part?.meshes[0];
      if (!cage || !surfaceView || !record) return;
      this.startDrag(event, hit, cage, surfaceView, record);
      return;
    }
    this.clickStart = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      button: event.button,
      time: performance.now(),
    };
  };

  private startDrag(
    event: PointerEvent,
    hit: { partId: string; i: number; j: number },
    cage: CageRuntime,
    view: SurfaceView,
    record: MeshRuntime,
  ): void {
    if (!this.setPointerFromEvent(event)) return;
    const index = hit.i * cage.cols + hit.j;
    if (index < 0 || index >= cage.display.length) return;
    const startPoint = cage.display[index]!.clone();
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(direction.clone(), startPoint);
    const startHit = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!startHit) return;
    const offset = startPoint.clone().sub(startHit);
    const original = this.snapshot?.surfaces.find((s) => s.id === view.id)?.surface ?? view.surface;
    const draft = cloneSurface(original);
    this.setSelectedPointInternal(hit.partId, hit.i, hit.j);
    this.dragGeneration += 1;
    this.drag = {
      pointerId: event.pointerId,
      partId: hit.partId,
      surfaceId: view.id,
      view,
      i: hit.i,
      j: hit.j,
      cage,
      record,
      isoBefore: this.isoByPart.get(hit.partId)?.object.visible ?? false,
      unitScale: this.unitScale,
      plane,
      offset,
      draft,
      originalSurface: original,
      originalModelPoint: [...original.controlPoints[hit.i]![hit.j]!] as Vec3,
      currentModelPoint: [...original.controlPoints[hit.i]![hit.j]!] as Vec3,
      snapshotAtStart: this.snapshot!,
      generation: this.dragGeneration,
      changed: false,
      pendingNdc: null,
      raf: null,
    };
    this.controls.enabled = false;
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort (some embedded browsers restrict it).
    }
    this.canvas.style.cursor = 'grabbing';
    const iso = this.isoByPart.get(hit.partId);
    if (iso) iso.object.visible = false;
    this.refreshCageSelectionColors();
    this.updateCageHighlights();
  }

  private setSelectedPointInternal(partId: string, i: number, j: number): void {
    this.selectedPartId = partId;
    this.selectedPoint = { i, j };
  }

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag) {
      if (event.pointerId !== drag.pointerId) return;
      event.preventDefault();
      this.setPointerFromEvent(event);
      drag.pendingNdc = this.pointerNdc.clone();
      if (drag.raf === null) {
        drag.raf = requestAnimationFrame(() => {
          drag.raf = null;
          this.applyDragPointer(drag);
        });
      }
      return;
    }
    if (event.buttons === 0 && event.target === this.canvas) {
      const now = performance.now();
      if (now - this.hoverAt < 45) return;
      this.hoverAt = now;
      const hit = this.pickHandle(event);
      if (hit) {
        this.canvas.style.cursor = this.selectedPartId === hit.partId ? 'grab' : 'pointer';
      } else {
        this.canvas.style.cursor = this.pickPart(event) ? 'pointer' : 'default';
      }
    }
  };

  private applyDragPointer(drag: DragState): void {
    if (!drag.pendingNdc || this.drag !== drag) return;
    const ndc = drag.pendingNdc;
    drag.pendingNdc = null;
    this.raycaster.setFromCamera(ndc, this.camera);
    const planeHit = this.raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!planeHit) return;
    const nextDisplay = planeHit.add(drag.offset);
    const model = displayToModel([nextDisplay.x, nextDisplay.y, nextDisplay.z], drag.unitScale);
    drag.currentModelPoint = model;
    drag.changed = true;
    drag.draft.controlPoints[drag.i]![drag.j] = [...model] as Vec3;
    try {
      this.previewSurfaceIntoDrag(drag);
    } catch {
      // Keep the last valid preview frame if a transient tessellation fails.
    }
  }

  private previewSurfaceIntoDrag(drag: DragState): void {
    const tess = this.snapshot?.metadata.tessellation ?? { uPerSpan: 8, vPerSpan: 8, maxSamples: 160 };
    const mesh = tessellateSurface(drag.draft, {
      uPerSpan: tess.uPerSpan,
      vPerSpan: tess.vPerSpan,
      maxSamples: tess.maxSamples,
    });
    const n = mesh.positions.length / 3;
    const positions = new Float32Array(n * 3);
    const normals = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = modelToDisplay([mesh.positions[i * 3]!, mesh.positions[i * 3 + 1]!, mesh.positions[i * 3 + 2]!], drag.unitScale);
      positions[i * 3] = p[0];
      positions[i * 3 + 1] = p[1];
      positions[i * 3 + 2] = p[2];
      const normal = normalize(modelToDisplay([mesh.normals[i * 3]!, mesh.normals[i * 3 + 1]!, mesh.normals[i * 3 + 2]!], 1));
      normals[i * 3] = normal[0];
      normals[i * 3 + 1] = normal[1];
      normals[i * 3 + 2] = normal[2];
    }
    const geometry = drag.record.geometry;
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const quality = drag.view.quality;
    drag.record.colorK = new THREE.Float32BufferAttribute(buildCurvatureColors(mesh.gaussian, quality.gaussian.maxAbs), 3);
    drag.record.colorH = new THREE.Float32BufferAttribute(buildCurvatureColors(mesh.mean, quality.meanCurvature.maxAbs), 3);
    geometry.setAttribute('curvK', drag.record.colorK);
    geometry.setAttribute('curvH', drag.record.colorH);
    if (this.curvatureMode === 'gaussian') geometry.setAttribute('color', drag.record.colorK);
    else if (this.curvatureMode === 'mean') geometry.setAttribute('color', drag.record.colorH);
    this.updateCageFromSurface(drag.cage, drag.draft);
    this.requestRender();
  }

  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    if (this.drag) {
      if (event.pointerId === this.drag.pointerId) this.finishDrag(false);
      return;
    }
    const click = this.clickStart;
    this.clickStart = null;
    if (!click || click.pointerId !== event.pointerId || click.button !== 0) return;
    const dx = event.clientX - click.x;
    const dy = event.clientY - click.y;
    if (dx * dx + dy * dy > 25) return;
    const partId = this.pickPart(event);
    this.callbacks.onSelectPart(partId);
  };

  private readonly onWindowPointerCancel = (event: PointerEvent): void => {
    if (this.drag && event.pointerId === this.drag.pointerId) {
      this.cancelDragInternal();
      this.callbacks.onSelectPart(this.selectedPartId);
    }
    this.clickStart = null;
  };

  private readonly onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.drag) {
      this.cancelDragInternal();
    }
  };

  private finishDrag(cancelledBySnapshot: boolean): void {
    const drag = this.drag;
    if (!drag) return;
    if (drag.raf !== null) {
      cancelAnimationFrame(drag.raf);
      drag.raf = null;
    }
    if (drag.pendingNdc) this.applyDragPointer(drag);
    this.drag = null;
    this.controls.enabled = true;
    try {
      this.canvas.releasePointerCapture(drag.pointerId);
    } catch {
      // Ignore capture release failures.
    }
    this.canvas.style.cursor = 'default';
    if (cancelledBySnapshot) return;
    if (!drag.changed) {
      const iso = this.isoByPart.get(drag.partId);
      if (iso) iso.object.visible = drag.isoBefore && this.showIso;
      this.requestRender();
      return;
    }
    const generation = drag.generation;
    let result: Promise<boolean> | boolean;
    try {
      result = this.callbacks.onPointCommit(drag.partId, drag.i, drag.j, drag.currentModelPoint);
    } catch {
      result = false;
    }
    Promise.resolve(result).then(
      (ok) => {
        if (ok) return;
        if (this.dragGeneration === generation && this.snapshot === drag.snapshotAtStart) {
          this.revertDragPreview(drag);
        }
      },
      () => {
        if (this.dragGeneration === generation && this.snapshot === drag.snapshotAtStart) {
          this.revertDragPreview(drag);
        }
      },
    );
  }

  private revertDragPreview(drag: DragState): void {
    const part = this.parts.get(drag.partId);
    if (part) {
      const rec = part.meshes[0];
      if (rec) {
        const restore = { ...drag, draft: cloneSurface(drag.originalSurface), record: rec, cage: this.cages.get(drag.partId) ?? drag.cage };
        this.previewSurfaceIntoDrag(restore);
      }
    }
    const iso = this.isoByPart.get(drag.partId);
    if (iso) iso.object.visible = drag.isoBefore && this.showIso;
    this.refreshCageSelectionColors();
    this.updateCageHighlights();
    this.requestRender();
  }

  private cancelDragInternal(): void {
    const drag = this.drag;
    if (!drag) return;
    if (drag.raf !== null) cancelAnimationFrame(drag.raf);
    this.drag = null;
    this.controls.enabled = true;
    try {
      this.canvas.releasePointerCapture(drag.pointerId);
    } catch {
      // Ignore.
    }
    this.canvas.style.cursor = 'default';
    const iso = this.isoByPart.get(drag.partId);
    if (iso) iso.object.visible = drag.isoBefore && this.showIso;
    // Restore the last server geometry locally; the next snapshot will also
    // contain it, so this doubles as an immediate visual rollback.
    try {
      const restore = { ...drag, draft: cloneSurface(drag.originalSurface), record: drag.record, cage: drag.cage };
      this.previewSurfaceIntoDrag(restore);
    } catch {
      // Restoring is best-effort; a fresh snapshot follows immediately.
    }
    this.refreshCageSelectionColors();
    this.updateCageHighlights();
    this.requestRender();
  }
}

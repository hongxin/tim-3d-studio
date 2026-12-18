/** Shared curvature color ramp, used by the WebGL vertex colors and the CSS legend. */

import * as THREE from 'three';

export type CurvatureMode = 'off' | 'gaussian' | 'mean';

export const CURVATURE_HEX = {
  negative: '#43B8B4',
  zero: '#DED7C7',
  positive: '#FF7A59',
} as const;

export const CURVATURE_CSS_GRADIENT = `linear-gradient(90deg, ${CURVATURE_HEX.negative} 0%, ${CURVATURE_HEX.zero} 50%, ${CURVATURE_HEX.positive} 100%)`;

// THREE.Color(hex) converts sRGB to the renderer's linear working space. Vertex
// color attributes are consumed in that linear working space.
const NEG = new THREE.Color(CURVATURE_HEX.negative);
const ZERO = new THREE.Color(CURVATURE_HEX.zero);
const POS = new THREE.Color(CURVATURE_HEX.positive);

function rampColor(normalized: number): [number, number, number] {
  const t = Math.sign(normalized) * Math.pow(Math.min(1, Math.abs(normalized)), 0.72);
  const a = t < 0 ? ZERO : ZERO;
  const b = t < 0 ? NEG : POS;
  const f = Math.abs(t);
  return [a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f];
}

/** Convert scalar curvature values to a linear-RGB Float32Array for THREE vertex colors. */
export function buildCurvatureColors(values: Float32Array, maxAbs: number): Float32Array {
  const out = new Float32Array(values.length * 3);
  const scale = Number.isFinite(maxAbs) && maxAbs > 1e-15 ? maxAbs : 0;
  for (let i = 0; i < values.length; i++) {
    const t = scale > 0 ? values[i]! / scale : 0;
    const c = rampColor(t);
    out[i * 3] = c[0];
    out[i * 3 + 1] = c[1];
    out[i * 3 + 2] = c[2];
  }
  return out;
}

/** Small CSS/key helper for the Inspector mini-legend. */
export function curvatureCssGradient(): string {
  return CURVATURE_CSS_GRADIENT;
}

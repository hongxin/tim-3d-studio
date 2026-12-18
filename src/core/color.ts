/** Color helpers. Documents store human-facing sRGB; glTF/PBR bundles carry linear RGB. */

export type Rgba = [number, number, number, number];

export function srgbChannelToLinear(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function linearChannelToSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export function hexToRgba(hex: string, alpha = 1): Rgba {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(clean)) {
    if (clean.length === 3) {
      return hexToRgba(`#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`, alpha);
    }
    throw new Error(`invalid color "${hex}" (expected #RRGGBB)`);
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : alpha;
  return [r, g, b, Math.min(1, Math.max(0, a))];
}

export function rgbaToHex(rgba: Rgba): string {
  const c = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${c(rgba[0])}${c(rgba[1])}${c(rgba[2])}`.toUpperCase();
}

export function hexToLinear(hex: string): [number, number, number] {
  const rgba = hexToRgba(hex);
  return [srgbChannelToLinear(rgba[0]), srgbChannelToLinear(rgba[1]), srgbChannelToLinear(rgba[2])];
}

export function linearToHex(r: number, g: number, b: number): string {
  return rgbaToHex([linearChannelToSrgb(r), linearChannelToSrgb(g), linearChannelToSrgb(b), 1]);
}

/**
 * curated studio palette. The first entries are deliberately low-chroma so
 * generative forms read as sculptural objects rather than rainbow demos.
 */
export const PALETTE = [
  '#D7F261',
  '#F3EEE2',
  '#FF7A59',
  '#8CE0D0',
  '#E7B85C',
  '#B7A6FF',
  '#96B8FF',
  '#D9D4C7',
] as const;

export function nextPalette(index: number): string {
  return PALETTE[index % PALETTE.length]!;
}

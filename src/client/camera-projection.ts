/** Horizontal/vertical field-of-view conversion for the studio perspective camera. */

const DEG = Math.PI / 180;

/** Convert a vertical FOV (degrees) to the matching horizontal FOV at a given aspect ratio. */
export function horizontalFovFromVertical(verticalFovDeg: number, aspect: number): number {
  const safeAspect = Math.max(1e-6, aspect);
  return (2 * Math.atan(Math.tan((verticalFovDeg * DEG) / 2) * safeAspect)) / DEG;
}

/** Convert a horizontal FOV (degrees) to the matching vertical FOV at a given aspect ratio. */
export function verticalFovFromHorizontal(horizontalFovDeg: number, aspect: number): number {
  const safeAspect = Math.max(1e-6, aspect);
  return (2 * Math.atan(Math.tan((horizontalFovDeg * DEG) / 2) / safeAspect)) / DEG;
}

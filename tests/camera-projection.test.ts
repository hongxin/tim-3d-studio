import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  horizontalFovFromVertical,
  verticalFovFromHorizontal,
} from '../src/client/camera-projection.ts';

test('preserving the horizontal FOV keeps the studio framing across inspector-dock aspects', () => {
  // The default 36° vertical FOV at the 807×924 stage with the inspector open.
  const lockedHorizontal = horizontalFovFromVertical(36, 807 / 924);
  for (const aspect of [1153 / 924, 993 / 824, 640 / 900]) {
    const vertical = verticalFovFromHorizontal(lockedHorizontal, aspect);
    const measuredHorizontal = horizontalFovFromVertical(vertical, aspect);
    assert.ok(
      Math.abs(measuredHorizontal - lockedHorizontal) < 1e-9,
      `horizontal FOV drifted at aspect ${aspect}: ${measuredHorizontal} vs ${lockedHorizontal}`,
    );
  }
});

test('horizontal/vertical FOV conversion round-trips', () => {
  for (const aspect of [0.6, 0.873, 1, 1.248, 2.4]) {
    const vertical = 36;
    assert.ok(
      Math.abs(verticalFovFromHorizontal(horizontalFovFromVertical(vertical, aspect), aspect) - vertical) < 1e-9,
      `vertical FOV did not round-trip at aspect ${aspect}`,
    );
  }
});

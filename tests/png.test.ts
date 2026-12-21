import test from 'node:test';
import assert from 'node:assert/strict';
import { composePngGrid, decodePng, encodePng } from '../src/core/image/png.js';

test('png: RGBA encode/decode round-trips colours and alpha', () => {
  const width = 3;
  const height = 2;
  const rgba = Uint8Array.from([
    255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0,
    255, 255, 255, 255, 30, 40, 50, 200, 7, 8, 9, 255,
  ]);
  const png = encodePng({ width, height, rgba }, { alpha: true });
  const decoded = decodePng(png);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.deepEqual(Array.from(decoded.rgba), Array.from(rgba));

  const rgb = encodePng({ width, height, rgba }, { alpha: false });
  const opaque = decodePng(rgb);
  assert.deepEqual(Array.from(opaque.rgba), Array.from([
    255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255,
    255, 255, 255, 255, 30, 40, 50, 255, 7, 8, 9, 255,
  ]));
});

test('png: grid composition lays out panels and validates its input', () => {
  const red = encodePng({ width: 1, height: 1, rgba: Uint8Array.from([255, 0, 0, 255]) });
  const blue = encodePng({ width: 1, height: 1, rgba: Uint8Array.from([0, 0, 255, 255]) });
  const grid = decodePng(composePngGrid([red, blue], 2));
  assert.equal(grid.width, 2);
  assert.equal(grid.height, 1);
  assert.deepEqual(Array.from(grid.rgba), [255, 0, 0, 255, 0, 0, 255, 255]);
  assert.throws(() => composePngGrid([red], 2), /rectangular/);
  const wide = encodePng({ width: 2, height: 1, rgba: new Uint8Array(8).fill(255) });
  assert.throws(() => composePngGrid([red, wide], 2), /identical dimensions/);
  assert.throws(() => decodePng(Uint8Array.from([1, 2, 3])), /signature/);
});

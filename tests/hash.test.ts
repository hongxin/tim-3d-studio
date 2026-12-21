import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256Hex } from '../src/core/hash/sha256.js';

test('sha256: known FIPS 180-4 vectors and byte parity with node:crypto', () => {
  const encoder = new TextEncoder();
  const vectors: Array<[string, string]> = [
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ];
  for (const [input, expected] of vectors) {
    assert.equal(sha256Hex(encoder.encode(input)), expected);
  }
  const bytes = new Uint8Array(100_003);
  for (let index = 0; index < bytes.length; index++) bytes[index] = (index * 37 + 11) & 0xff;
  assert.equal(sha256Hex(bytes), createHash('sha256').update(bytes).digest('hex'));
});

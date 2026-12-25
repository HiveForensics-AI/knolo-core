import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSidecar, serializeSidecar } from '../dist/index.js';

const sidecarWith = (...blocks) => ({
  version: 1,
  packFingerprint: 'fnv1a-00000000',
  modelId: 'model',
  dimension: 2,
  metric: 'cosine',
  createdAt: '2026-01-01T00:00:00.000Z',
  blocks,
});
const good = { blockId: 0, vector: [1, 0] };
const revoked = (target) => {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
};

test('a refused semantic sidecar names the block and the value', () => {
  const cases = [
    [
      { blockId: 1, vector: [1, 0, 0] },
      'vector must be an array matching dimension. blocks[1].vector has 3 entries, and dimension is 2.',
    ],
    [
      { blockId: 1, vector: new Float32Array([1, 0]) },
      'vector must be an array matching dimension. blocks[1].vector is a typed array. Use Array.from(vector).',
    ],
    [
      { blockId: 1 },
      'vector must be an array matching dimension. blocks[1].vector is missing.',
    ],
    [
      { blockId: 1, vector: '1,0' },
      'vector must be an array matching dimension. blocks[1].vector is not an array.',
    ],
    [
      {
        blockId: 1,
        vector: new Proxy([1, 0], {
          get: (target, key) => (key === 'length' ? Symbol('x') : target[key]),
        }),
      },
      'vector must be an array matching dimension. blocks[1].vector is not an array.',
    ],
    [
      { blockId: 1, vector: revoked([1, 0]) },
      'vector must be an array matching dimension. blocks[1].vector is not an array.',
    ],
    [
      { blockId: 1, vector: revoked(new Float32Array([1, 0])) },
      'vector must be an array matching dimension. blocks[1].vector is not an array.',
    ],
    [
      revoked(good),
      'each block entry must be a plain object. blocks[1] is not one.',
    ],
    [
      { blockId: 1, vector: [1, NaN] },
      'vector entries must be finite numbers. blocks[1].vector[1] is NaN.',
    ],
    [
      { blockId: 1, vector: ['1', 0] },
      'vector entries must be finite numbers. blocks[1].vector[0] is a value of type string.',
    ],
    [
      { blockId: 1, vector: [1, ,] },
      'vector must not contain sparse holes. blocks[1].vector[1] is missing.',
    ],
    [
      { blockId: 0, vector: [1, 0] },
      'blockId must be a unique non-negative safe integer. blocks[1] uses 0 again.',
    ],
    [
      { blockId: '1', vector: [1, 0] },
      'blockId must be a unique non-negative safe integer. blocks[1].blockId is not one.',
    ],
    [[1, 0], 'each block entry must be a plain object. blocks[1] is not one.'],
  ];
  for (const [block, message] of cases) {
    assert.throws(() => serializeSidecar(sidecarWith(good, block)), {
      message: `Invalid semantic sidecar: ${message}`,
    });
  }

  // JSON has no NaN: JSON.stringify() writes null for it.
  const text = JSON.stringify(sidecarWith({ blockId: 0, vector: [NaN, 0] }));
  assert.throws(() => parseSidecar(text), {
    message:
      'Invalid semantic sidecar: vector entries must be finite numbers. blocks[0].vector[0] is null.',
  });
});

test('the vectors of an embedding provider serialize after Array.from()', () => {
  const vector = Array.from(new Float32Array([0.5, 0.25]));
  const sidecar = sidecarWith(good, { blockId: 1, vector });
  assert.deepEqual(parseSidecar(serializeSidecar(sidecar)), sidecar);
});

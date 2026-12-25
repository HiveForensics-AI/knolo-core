import assert from 'node:assert/strict';
import test from 'node:test';
import { cegBindingId } from '../dist/experimental/kar/authoring/index.js';

const BASE_PARTS = {
  nodeId: 'sha256-' + 'a'.repeat(64),
  evidenceId: 'ev-1',
  requirements: ['r1', 'r2'],
  authority: 1,
  unauthorized: null,
  validFrom: null,
  validUntil: null,
  provenance: null,
};

test('cegBindingId rejects non-plain objects and unknown own keys including __proto__', () => {
  for (const bad of [
    Object.assign(new Date(), BASE_PARTS),
    Object.assign(new Map(), BASE_PARTS),
    Object.assign(Object.create({ extra: 1 }), BASE_PARTS),
    { ...BASE_PARTS, extraField: 'ignored' },
    JSON.parse(JSON.stringify(BASE_PARTS).replace(/}$/, ',"__proto__":{"x":1}}')),
  ]) {
    assert.throws(() => cegBindingId(bad), TypeError);
  }

  // Null-prototype plain object with exact 8 keys stays accepted.
  const nullProto = Object.assign(Object.create(null), BASE_PARTS);
  assert.equal(cegBindingId(nullProto), cegBindingId(BASE_PARTS));
});

test('cegBindingId rejects requirements array length mutation during iteration', () => {
  // Length-shrinking getter must not hide invalid trailing elements.
  const shrinking = [];
  Object.defineProperty(shrinking, '0', {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 1;
      return 'r1';
    },
  });
  shrinking[1] = 123;
  assert.throws(
    () => cegBindingId({ ...BASE_PARTS, requirements: shrinking }),
    TypeError
  );

  // Length-growing getter must fail closed instead of looping.
  const growing = [];
  Object.defineProperty(growing, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growing.push('r2');
      return 'r1';
    },
  });
  assert.throws(
    () => cegBindingId({ ...BASE_PARTS, requirements: growing }),
    TypeError
  );
});

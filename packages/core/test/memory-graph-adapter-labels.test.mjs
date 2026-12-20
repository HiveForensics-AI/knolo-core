import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

function makeMemory(overrides = {}) {
  return {
    version: 1,
    id: 'mem_1',
    kind: 'note',
    text: 'Check label validation',
    labels: [],
    ts: 10,
    actor: 'alice',
    links: [],
    ...overrides,
  };
}

test('memoryToClaimOps rejects non-array, non-string, and sparse labels instead of throwing TypeError or reading holes', () => {
  for (const invalid of [
    123,
    true,
    { a: 'alpha' },
    new Set(['alpha']),
    new String('ab'),
  ]) {
    assert.throws(
      () => memoryToClaimOps(makeMemory({ labels: invalid })),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /labels/i.test(err.message)
    );
  }

  const sparse = new Array(1);
  assert.throws(
    () => memoryToClaimOps(makeMemory({ labels: sparse })),
    /sparse/i
  );

  // Even if Array.prototype has an indexed property, a sparse labels array must fail closed.
  Object.defineProperty(Array.prototype, 0, {
    value: 'leaked.label',
    configurable: true,
    writable: true,
  });
  try {
    assert.throws(
      () => memoryToClaimOps(makeMemory({ labels: new Array(1) })),
      /sparse/i
    );
  } finally {
    delete Array.prototype[0];
  }

  assert.throws(
    () => memoryToClaimOps(makeMemory({ labels: ['alpha', 42] })),
    /strings/i
  );
});

test('memoryToClaimOps snapshots indexed label getters once', () => {
  let reads = 0;
  const labels = [];
  Object.defineProperty(labels, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'alpha' : 'mutated';
    },
  });

  const ops = memoryToClaimOps(makeMemory({ labels }));
  assert.equal(reads, 1);
  assert.ok(ops.some((op) => op.op === 'upsert_node' && op.label === 'alpha'));
  assert.equal(
    ops.some((op) => op.op === 'upsert_node' && op.label === 'mutated'),
    false
  );
});

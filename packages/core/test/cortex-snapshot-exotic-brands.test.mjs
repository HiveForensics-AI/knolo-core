import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotCortexJson } from '../dist/cortex/snapshot.js';

test('snapshotCortexJson rejects reparented exotic built-in objects', () => {
  assert.deepEqual(snapshotCortexJson({ ok: true }, 'root'), Object.assign(Object.create(null), { ok: true }));

  for (const ctor of [() => new Date(), () => new Map(), () => new Set(), () => new RegExp('a')]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    exotic.a = 1;
    assert.throws(
      () => snapshotCortexJson(exotic, 'root'),
      (err) => err?.code === 'CORTEX_TRACE_INVALID'
    );
  }
});

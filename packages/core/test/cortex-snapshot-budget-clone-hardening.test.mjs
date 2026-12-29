import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';
import {
  MAX_SNAPSHOT_DEPTH,
  cloneSnapshotJson,
  createCortexSnapshotCache,
  normalizeCortexError,
  snapshotCortexJson,
} from '../dist/cortex/snapshot.js';

test('snapshotCortexJson rejects non-positive, non-integer, NaN, Infinity, and -0 maxNodes budgets', () => {
  const badBudgets = [NaN, Infinity, -Infinity, 0, -0, -5, 1.5, '10', null];
  for (const budget of badBudgets) {
    assert.throws(
      () =>
        snapshotCortexJson(
          { a: 1 },
          'trace',
          createCortexSnapshotCache(),
          budget
        ),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_TRACE_INVALID' &&
        err.path === 'trace'
    );
  }
});

test('snapshotCortexJson rejects non-string path and malformed or TOCTOU cache objects with CortexError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const badPath of [null, 42, Symbol('p'), revoked]) {
    assert.throws(
      () => snapshotCortexJson({ ok: true }, badPath),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_TRACE_INVALID' &&
        err.path === 'trace'
    );
  }

  const badCaches = [null, {}, { memo: {} }, revoked];
  for (const badCache of badCaches) {
    assert.throws(
      () => snapshotCortexJson({ ok: true }, 'trace.input', badCache),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_TRACE_INVALID' &&
        err.path === 'trace.input'
    );
  }

  let memoReads = 0;
  const backing = new WeakMap();
  const toctouCache = {
    get memo() {
      memoReads += 1;
      if (memoReads > 1) {
        throw new Error('memo re-read');
      }
      return backing;
    },
  };
  const snap = snapshotCortexJson({ a: { b: 1 } }, 'trace', toctouCache);
  assert.equal(memoReads, 1);
  assert.equal(snap.a.b, 1);
});

test('cloneSnapshotJson rejects cyclic graphs, excessive depth, revoked Proxies, and sparse arrays with CortexError', () => {
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(
    () => cloneSnapshotJson(cyclic),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  let deep = { leaf: true };
  for (let i = 0; i <= MAX_SNAPSHOT_DEPTH + 2; i += 1) {
    deep = { child: deep };
  }
  assert.throws(
    () => cloneSnapshotJson(deep),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => cloneSnapshotJson(revoked),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const sparse = [1, , 3];
  assert.throws(
    () => cloneSnapshotJson(sparse),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});

test('normalizeCortexError ignores inherited Object.prototype.path and sanitizes non-string fallbacks', () => {
  Object.defineProperty(Object.prototype, 'path', {
    value: '/polluted/path',
    configurable: true,
    writable: true,
  });
  try {
    const err = new CortexError('CORTEX_TRACE_INVALID', 'bad trace');
    delete err.path;
    const normalized = normalizeCortexError(err, 'fallback msg', 'trace.root');
    assert.deepEqual(normalized, {
      code: 'CORTEX_TRACE_INVALID',
      message: 'bad trace',
      path: 'trace.root',
    });

    const fallbackSanitized = normalizeCortexError('non-error', 123, null);
    assert.equal(fallbackSanitized.code, 'CORTEX_TRACE_INVALID');
    assert.equal(typeof fallbackSanitized.message, 'string');
    assert.equal(typeof fallbackSanitized.path, 'string');
    assert.ok(fallbackSanitized.message.length > 0);
    assert.ok(fallbackSanitized.path.length > 0);
  } finally {
    delete Object.prototype.path;
  }
});

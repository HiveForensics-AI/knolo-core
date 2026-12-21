import assert from 'node:assert/strict';
import test from 'node:test';

import { planDigestOf } from '../dist/cortex/kar.js';

test('planDigestOf bounds shared-reference DAG expansion instead of hanging or OOMing', () => {
  let node = [1, 2];
  for (let i = 0; i < 30; i += 1) {
    node = [node, node];
  }
  const t0 = Date.now();
  assert.throws(
    () => planDigestOf({ dag: node }),
    (err) => err?.code === 'CORTEX_KAR_UNBOUND' && /maximum node count/i.test(err.message),
  );
  assert.ok(Date.now() - t0 < 2000, 'DAG rejection must complete rapidly');
});

test('planDigestOf rejects array length mutation during snapshotting', () => {
  const arr = [];
  Object.defineProperty(arr, 0, {
    enumerable: true,
    get() {
      arr.push('extra');
      return 'first';
    },
  });
  arr.length = 1;
  assert.throws(
    () => planDigestOf({ items: arr }),
    (err) => err?.code === 'CORTEX_KAR_UNBOUND' && /mutated during snapshot/i.test(err.message),
  );
});

test('planDigestOf rejects prototype-stripped built-ins and arguments objects', () => {
  const strippedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const strippedError = Object.setPrototypeOf(new Error('x'), Object.prototype);
  const argsObj = (function () { return arguments; })();

  for (const bad of [strippedDate, strippedError, argsObj]) {
    assert.throws(
      () => planDigestOf(bad),
      (err) => err?.code === 'CORTEX_KAR_UNBOUND',
    );
    assert.throws(
      () => planDigestOf({ nested: bad }),
      (err) => err?.code === 'CORTEX_KAR_UNBOUND',
    );
  }
});

test('planDigestOf rejects oversized array before reading element getters', () => {
  const giant = new Array(100_000);
  let getterCalled = false;
  Object.defineProperty(giant, 0, {
    enumerable: true,
    get() {
      getterCalled = true;
      return 1;
    },
  });
  assert.throws(
    () => planDigestOf({ items: giant }),
    (err) => err?.code === 'CORTEX_KAR_UNBOUND' && /maximum node count/i.test(err.message),
  );
  assert.equal(getterCalled, false);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { applyChanges, combinations } from '../dist/kite/counterfactual.js';
import { KiteError } from '../dist/kite/errors.js';

test('combinations and applyChanges throw KiteError (not raw TypeError) on revoked Proxies and mid-traversal revocations', () => {
  const { proxy: revObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();
  const { proxy: revMap, revoke: revokeMap } = Proxy.revocable(new Map(), {});
  revokeMap();

  const base = new Map([['ob-1', true]]);

  assert.throws(
    () => combinations(revArr, 1),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => combinations(revObj, 1),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => applyChanges(revMap, []),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => applyChanges(base, revArr),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => applyChanges(base, [revObj]),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Proxy revoking mid-iteration in combinations and applyChanges
  const revItems = Proxy.revocable(['a', 'b'], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '1') revItems.revoke();
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () => combinations(revItems.proxy, 1),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const revChange = Proxy.revocable(
    { id: 'c1', obligationId: 'ob-1', kind: 'retract' },
    {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'obligationId') revChange.revoke();
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.throws(
    () => applyChanges(base, [revChange.proxy]),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Throwing getOwnPropertyDescriptor trap on change
  const throwingChange = new Proxy(
    { obligationId: 'ob-1', kind: 'retract' },
    {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'obligationId') throw new Error('desc boom');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.throws(
    () => applyChanges(base, [throwingChange]),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('combinations and applyChanges reject 0->-0 length mutations, O(1) sparse arrays, and stripped web/generator exotics', async () => {
  const base = new Map([['ob-1', true]]);
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // 0 -> -0 length mutation on empty array
    let comboLenReads = 0;
    const mutZeroCombo = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          comboLenReads += 1;
          return comboLenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => combinations(mutZeroCombo, 0),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );

    let changeLenReads = 0;
    const mutZeroChanges = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          changeLenReads += 1;
          return changeLenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => applyChanges(base, mutZeroChanges),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );

    // Sparse array O(1)
    const sparse10M = new Array(10_000_000);
    const start = Date.now();
    assert.throws(
      () => combinations(sparse10M, 1),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
    assert.throws(
      () => applyChanges(base, sparse10M),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
    assert.ok(Date.now() - start < 250);

    // Stripped web/generator/error/rejected-Promise exotics in changes
    const rejected = Promise.reject(new Error('counterfactual-rejected'));
    rejected.catch(() => {});
    Object.setPrototypeOf(rejected, null);
    const exotics = [
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new DOMException('boom'), null),
      Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
      Object.setPrototypeOf(new AbortController().signal, null),
      Object.setPrototypeOf(new AbortController(), null),
      Object.setPrototypeOf(new Blob(['a']), null),
      Object.setPrototypeOf(new TextEncoder(), null),
      Object.setPrototypeOf(new TextDecoder(), null),
      Object.setPrototypeOf((async function* () {})(), null),
      Object.create(Object.create(null)),
      rejected,
    ];
    for (const exotic of exotics) {
      Object.assign(exotic, {
        id: 'c1',
        obligationId: 'ob-1',
        kind: 'retract',
      });
      assert.throws(
        () => applyChanges(base, [exotic]),
        (err) =>
          err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
      );
    }

    // Valid null-prototype change still succeeds
    const nullChange = Object.assign(Object.create(null), {
      id: 'c1',
      obligationId: 'ob-1',
      kind: 'retract',
    });
    const out = applyChanges(base, [nullChange]);
    assert.equal(out.get('ob-1'), false);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

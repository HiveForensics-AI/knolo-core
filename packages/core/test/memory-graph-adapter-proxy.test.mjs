import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

function makeMemory(overrides = {}) {
  return {
    version: 1,
    id: 'mem_1',
    kind: 'note',
    text: 'Check invariants',
    labels: [],
    ts: 10,
    actor: 'alice',
    links: [],
    ...overrides,
  };
}

function makeLink(overrides = {}) {
  return {
    version: 1,
    id: 'lnk_1',
    from: 'mem_1',
    to: 'mem_2',
    relation: 'supports',
    ts: 12,
    actor: 'alice',
    ...overrides,
  };
}

function isCleanValidationError(err, pattern) {
  return (
    err instanceof Error &&
    !(err instanceof TypeError) &&
    err.name === 'Error' &&
    pattern.test(err.message)
  );
}

test('memoryToClaimOps fails closed with structured Error (not raw TypeError) on revoked Proxies and throwing traps/getters', () => {
  const { proxy: revObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  assert.throws(
    () => memoryToClaimOps(revObj),
    (err) => isCleanValidationError(err, /plain object/i)
  );
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: revArr })),
    (err) => isCleanValidationError(err, /links/i)
  );
  assert.throws(
    () => memoryToClaimOps(makeMemory({ labels: revArr })),
    (err) => isCleanValidationError(err, /labels/i)
  );
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: [revObj] })),
    (err) => isCleanValidationError(err, /link/i)
  );

  // Proxy revoking mid-read on memory fields and link fields
  const revocableMem = Proxy.revocable(makeMemory(), {
    get(target, prop, receiver) {
      if (prop === 'ts') revocableMem.revoke();
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => memoryToClaimOps(revocableMem.proxy),
    (err) => isCleanValidationError(err, /memory/i)
  );

  const throwingGetterMem = makeMemory();
  Object.defineProperty(throwingGetterMem, 'links', {
    enumerable: true,
    get() {
      throw new TypeError('hostile links getter');
    },
  });
  assert.throws(
    () => memoryToClaimOps(throwingGetterMem),
    (err) => isCleanValidationError(err, /links/i)
  );

  const throwingLink = makeLink();
  Object.defineProperty(throwingLink, 'relation', {
    enumerable: true,
    get() {
      throw new TypeError('hostile relation getter');
    },
  });
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: [throwingLink] })),
    (err) => isCleanValidationError(err, /link/i)
  );

  // Array revoking mid-iteration
  const revocableLabels = Proxy.revocable(['a', 'b'], {
    get(target, prop, receiver) {
      if (prop === '1') revocableLabels.revoke();
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => memoryToClaimOps(makeMemory({ labels: revocableLabels.proxy })),
    (err) => isCleanValidationError(err, /labels/i)
  );
});

test('memoryToClaimOps rejects sparse 10M arrays in O(1), -0 lengths, 0->-0 length mutations, and stripped web/generator exotics', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // O(1) sparse 10M labels and links (empty and index-0 set)
    const sparse10M = new Array(10_000_000);
    const sparseHeadSet = new Array(10_000_000);
    sparseHeadSet[0] = 'ops';
    const sparseLinksHeadSet = new Array(10_000_000);
    sparseLinksHeadSet[0] = makeLink();

    const start = Date.now();
    assert.throws(
      () => memoryToClaimOps(makeMemory({ labels: sparse10M })),
      (err) => isCleanValidationError(err, /sparse|length/i)
    );
    assert.throws(
      () => memoryToClaimOps(makeMemory({ labels: sparseHeadSet })),
      (err) => isCleanValidationError(err, /sparse|length/i)
    );
    assert.throws(
      () => memoryToClaimOps(makeMemory({ links: sparse10M })),
      (err) => isCleanValidationError(err, /sparse|length/i)
    );
    assert.throws(
      () => memoryToClaimOps(makeMemory({ links: sparseLinksHeadSet })),
      (err) => isCleanValidationError(err, /sparse|length/i)
    );
    assert.ok(Date.now() - start < 250);

    // -0 length and 0 -> -0 end-length mutation
    for (const field of ['labels', 'links']) {
      const negZeroLen = new Proxy([], {
        get(target, prop, receiver) {
          if (prop === 'length') return -0;
          return Reflect.get(target, prop, receiver);
        },
      });
      assert.throws(
        () => memoryToClaimOps(makeMemory({ [field]: negZeroLen })),
        (err) => isCleanValidationError(err, new RegExp(field, 'i'))
      );

      let lenReads = 0;
      const mutZeroToNegZero = new Proxy([], {
        get(target, prop, receiver) {
          if (prop === 'length') {
            lenReads += 1;
            return lenReads === 1 ? 0 : -0;
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      assert.throws(
        () => memoryToClaimOps(makeMemory({ [field]: mutZeroToNegZero })),
        (err) => isCleanValidationError(err, new RegExp(field, 'i'))
      );
    }

    // Stripped web/generator/error/rejected-Promise exotics
    const rejected = Promise.reject(new Error('graph-adapter-rejected'));
    rejected.catch(() => {});
    Object.setPrototypeOf(rejected, null);
    const exotics = [
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new DOMException('boom'), null),
      Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
      Object.setPrototypeOf(new AbortController().signal, null),
      Object.setPrototypeOf(new Blob(['a']), null),
      Object.setPrototypeOf(new TextEncoder(), null),
      Object.setPrototypeOf(new TextDecoder(), null),
      Object.setPrototypeOf((async function* () {})(), null),
      Object.create(Object.create(null)),
      rejected,
    ];
    for (const exotic of exotics) {
      Object.assign(exotic, makeMemory());
      assert.throws(
        () => memoryToClaimOps(exotic),
        (err) => isCleanValidationError(err, /plain object/i)
      );
    }

    // Valid null-prototype memory & link still succeed
    const nullLink = Object.assign(Object.create(null), makeLink());
    const nullMem = Object.assign(
      Object.create(null),
      makeMemory({ labels: ['ops'], links: [nullLink] })
    );
    const ops = memoryToClaimOps(nullMem);
    assert.ok(ops.some((op) => op.op === 'add_edge' && op.p === 'supports'));

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

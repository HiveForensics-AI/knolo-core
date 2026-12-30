import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { comparePasses, runKarBenchmark } from '../bin/kar-benchmark.mjs';

const NOOP = () => {};

test('comparePasses snapshots each item field once across all metrics and rejects Symbol, -0, NaN, and throwing getters', () => {
  let relationReads = 0;
  let reqReads = 0;
  const left = {
    documentId: 'doc-1',
    human: true,
    role: 'human',
    reviewerId: 'alice',
    items: [
      {
        evidenceId: 'ev-1',
        get relation() {
          relationReads += 1;
          return relationReads === 1 ? 'supports' : 'opposes';
        },
        from: 'a',
        to: 'b',
        fromKind: 'right',
        toKind: 'obligation',
        get requirements() {
          reqReads += 1;
          return reqReads === 1 ? ['stated-support'] : ['tampered'];
        },
      },
    ],
  };
  const right = {
    documentId: 'doc-1',
    human: true,
    role: 'human',
    reviewerId: 'bob',
    items: [
      {
        evidenceId: 'ev-1',
        relation: 'supports',
        from: 'a',
        to: 'b',
        fromKind: 'right',
        toKind: 'obligation',
        requirements: ['stated-support'],
      },
    ],
  };

  const report = comparePasses(left, right);
  assert.equal(relationReads, 1);
  assert.equal(reqReads, 1);
  assert.equal(report.relation.agreement, 1);
  assert.equal(report.binding.agreement, 1);
  assert.equal(report.gates.stable, true);

  for (const badField of [
    Symbol('x'),
    -0,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    assert.throws(
      () =>
        comparePasses(
          {
            documentId: 'doc-1',
            items: [{ evidenceId: badField, relation: 'supports' }],
          },
          right
        ),
      /must be a JSON primitive/
    );
  }

  const throwingItem = {
    get evidenceId() {
      throw new Error('getter boom');
    },
  };
  assert.throws(
    () => comparePasses({ documentId: 'doc-1', items: [throwingItem] }, right),
    /must be a JSON primitive/
  );
});

test('comparePasses and runKarBenchmark reject revoked Proxies, prototype-stripped exotics, sparse 10M arrays, -0 length, and mid-traversal mutation', () => {
  const arr = [
    {
      evidenceId: 'ev-1',
      relation: 'supports',
      from: 'a',
      to: 'b',
      fromKind: 'right',
      toKind: 'obligation',
      requirements: ['stated-support'],
    },
  ];
  const mutating = new Proxy(arr, {
    get(target, prop, receiver) {
      if (prop === '0') {
        target.push({ evidenceId: 'ev-2', relation: 'requires' });
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      comparePasses(
        { documentId: 'doc-1', items: mutating },
        { documentId: 'doc-1', items: [] }
      ),
    /must not mutate/
  );

  const sparseHuge = [];
  sparseHuge.length = 10_000_000;
  assert.throws(
    () =>
      comparePasses(
        { documentId: 'doc-1', items: sparseHuge },
        { documentId: 'doc-1', items: [] }
      ),
    /Each annotation item must be a JSON object/
  );

  const negZeroLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      comparePasses(
        { documentId: 'doc-1', items: negZeroLen },
        { documentId: 'doc-1', items: [] }
      ),
    /items array/
  );

  const { proxy: revokedPass, revoke: revokePass } = Proxy.revocable(
    { documentId: 'doc-1', items: [] },
    {}
  );
  revokePass();
  assert.throws(
    () => comparePasses(revokedPass, { documentId: 'doc-1', items: [] }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Annotation passes must be objects/.test(err.message)
  );

  const { proxy: revokedItems, revoke: revokeItems } = Proxy.revocable([], {});
  revokeItems();
  assert.throws(
    () =>
      comparePasses(
        { documentId: 'doc-1', items: revokedItems },
        { documentId: 'doc-1', items: [] }
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /items array/.test(err.message)
  );

  const { proxy: revokedReqs, revoke: revokeReqs } = Proxy.revocable(
    ['stated-support'],
    {}
  );
  revokeReqs();
  assert.throws(
    () =>
      comparePasses(
        {
          documentId: 'doc-1',
          items: [{ evidenceId: 'ev-1', requirements: revokedReqs }],
        },
        { documentId: 'doc-1', items: [] }
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /string requirements/.test(err.message)
  );

  const { proxy: revokedArgs, revoke: revokeArgs } = Proxy.revocable(
    ['agreement'],
    {}
  );
  revokeArgs();
  assert.throws(
    () => runKarBenchmark(revokedArgs, {}),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /arguments must be an array/.test(err.message)
  );

  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(strippedRejected, NOOP, NOOP);
  const crossRealmWeakRef = Object.setPrototypeOf(
    vm.runInNewContext('new WeakRef({})'),
    null
  );
  const crossRealmRegistry = Object.setPrototypeOf(
    vm.runInNewContext('new FinalizationRegistry(() => {})'),
    null
  );
  const crossRealmRejected = Object.setPrototypeOf(
    vm.runInNewContext('Promise.reject(new Error("xr"))'),
    null
  );
  Promise.prototype.then.call(crossRealmRejected, NOOP, NOOP);

  for (const exotic of [
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(/a/, null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(1), null),
    strippedRejected,
    crossRealmWeakRef,
    crossRealmRegistry,
    crossRealmRejected,
    Object.defineProperty({}, Symbol.toStringTag, { value: 'Object' }),
  ]) {
    assert.throws(
      () => comparePasses(exotic, { documentId: 'doc-1', items: [] }),
      /Annotation passes must be objects/
    );
    assert.throws(
      () => runKarBenchmark(['agreement'], exotic),
      /flags must be an object/
    );
  }
});

test('kar-benchmark does not rely on Node-24 Error.isError', () => {
  const src = readFileSync(
    new URL('../bin/kar-benchmark.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(src.includes('Error.isError'), false);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  buildPack,
  mountPack,
  query,
  queryWithPlan,
  validateQueryOptions,
} from '../dist/index.js';

const NOOP = () => {};

test('validateQueryOptions rejects non-plain options, sparse string arrays, and negative zero bounds', () => {
  assert.throws(
    () => validateQueryOptions(Object.create({ topK: 5 })),
    /plain object/i
  );
  assert.throws(() => validateQueryOptions(null), /plain object/i);
  assert.throws(
    () => validateQueryOptions({ queryExpansion: null }),
    /plain object/i
  );
  assert.throws(() => validateQueryOptions({ graph: [] }), /plain object/i);
  assert.throws(
    () => validateQueryOptions({ semantic: Object.create({ enabled: true }) }),
    /plain object/i
  );

  const sparse = new Array(2);
  sparse[1] = 'refund';
  assert.throws(() => validateQueryOptions({ requirePhrases: sparse }));
  assert.throws(() => validateQueryOptions({ namespace: sparse }));
  assert.throws(() => validateQueryOptions({ source: sparse }));
  assert.throws(() => validateQueryOptions({ graph: { predicates: sparse } }));

  const hugeSparse = new Array(10_000_000);
  hugeSparse[9_999_999] = 'refund';
  assert.throws(() => validateQueryOptions({ requirePhrases: hugeSparse }));
  assert.throws(() => validateQueryOptions({ namespace: hugeSparse }));
  assert.throws(() => validateQueryOptions({ source: hugeSparse }));
  assert.throws(() =>
    validateQueryOptions({ graph: { predicates: hugeSparse } })
  );

  const negZeroLenProxy = new Proxy(['refund'], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() =>
    validateQueryOptions({ requirePhrases: negZeroLenProxy })
  );

  assert.throws(() => validateQueryOptions({ minScore: -0 }));
  assert.throws(() => validateQueryOptions({ queryExpansion: { weight: -0 } }));
  assert.throws(() =>
    validateQueryOptions({ semantic: { minLexConfidence: -0 } })
  );
  assert.throws(() =>
    validateQueryOptions({ semantic: { minSemanticScore: -0 } })
  );
  assert.throws(() =>
    validateQueryOptions({ semantic: { blend: { wLex: -0 } } })
  );
  assert.throws(() =>
    validateQueryOptions({ semantic: { blend: { wSem: -0 } } })
  );
});

test('validateQueryOptions rejects detached, shrunk OOB resizable, forged, or non-finite Float32Array embeddings', () => {
  assert.throws(() =>
    validateQueryOptions({
      semantic: { queryEmbedding: new Float32Array([1, Number.NaN]) },
    })
  );
  assert.throws(() =>
    validateQueryOptions({
      semantic: {
        queryEmbedding: new Float32Array([Number.POSITIVE_INFINITY, 0]),
      },
    })
  );

  const forged = Object.create(Float32Array.prototype);
  Object.defineProperty(forged, 'length', { value: 2 });
  assert.throws(() =>
    validateQueryOptions({ semantic: { queryEmbedding: forged } })
  );

  const detached = new Float32Array([1, 0]);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  assert.throws(() =>
    validateQueryOptions({ semantic: { queryEmbedding: detached } })
  );

  const rab = new ArrayBuffer(16, { maxByteLength: 64 });
  const oobView = new Float32Array(rab, 8, 2);
  rab.resize(4);
  assert.throws(() =>
    validateQueryOptions({ semantic: { queryEmbedding: oobView } })
  );

  const validRab = new ArrayBuffer(16, { maxByteLength: 64 });
  const validRabView = new Float32Array(validRab, 8, 2);
  validRabView.set([0.25, 0.75]);
  validateQueryOptions({
    semantic: { enabled: true, queryEmbedding: validRabView },
  });

  const crossRealm = vm.runInNewContext('new Float32Array([0.5, 0.5])');
  validateQueryOptions({
    topK: 5,
    minScore: 0,
    semantic: { enabled: true, queryEmbedding: crossRealm },
  });
  validateQueryOptions({
    semantic: { queryEmbedding: new Float32Array(0) },
  });
});

test('validateQueryOptions rejects prototype-stripped Errors, exotic brands, iterators, revoked proxies, and throwing getters', () => {
  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { topK: 5 }
  );
  assert.throws(() => validateQueryOptions(strippedErr), /plain object/i);

  const spoofedErr = Object.assign(
    Object.setPrototypeOf(new Error('spoofed'), null),
    { [Symbol.toStringTag]: 'Object', topK: 5 }
  );
  assert.throws(() => validateQueryOptions(spoofedErr), /plain object/i);

  const protoSpoofedErr = Object.assign(
    Object.setPrototypeOf(
      new Error('proto-spoofed'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    ),
    { enabled: true }
  );
  assert.throws(
    () => validateQueryOptions({ semantic: protoSpoofedErr }),
    /plain object/i
  );

  const argsObj = (function () {
    return arguments;
  })();
  assert.throws(() => validateQueryOptions(argsObj), /plain object/i);

  const rejectedPromise = Promise.reject(new Error('rejected'));
  rejectedPromise.catch(NOOP);
  const exotics = [
    Object.assign(Object.setPrototypeOf(rejectedPromise, null), { topK: 5 }),
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), { topK: 5 }),
    Object.assign(Object.setPrototypeOf(new FinalizationRegistry(NOOP), null), {
      topK: 5,
    }),
    Object.assign(Object.setPrototypeOf(new URL('https://example.com'), null), {
      topK: 5,
    }),
    Object.assign(Object.setPrototypeOf(new URLSearchParams('a=1'), null), {
      topK: 5,
    }),
    Object.assign(Object.setPrototypeOf(new AbortController().signal, null), {
      topK: 5,
    }),
    Object.assign(Object.setPrototypeOf(new Blob(['x']), null), { topK: 5 }),
    Object.assign(Object.setPrototypeOf(new TextEncoder(), null), { topK: 5 }),
    Object.assign(Object.setPrototypeOf(new TextDecoder(), null), { topK: 5 }),
    Object.assign(Object.setPrototypeOf(new DOMException('x'), null), {
      topK: 5,
    }),
    Object.assign(
      Object.setPrototypeOf(new DOMException('x'), Object.prototype),
      { topK: 5 }
    ),
    Object.assign(Object.setPrototypeOf((async function* () {})(), null), {
      topK: 5,
    }),
    Object.assign(Object.setPrototypeOf(new Map().values(), null), { topK: 5 }),
    Object.assign(Object.setPrototypeOf(new Set().values(), null), { topK: 5 }),
  ];
  for (const exotic of exotics) {
    assert.throws(() => validateQueryOptions(exotic), /plain object/i);
    assert.throws(
      () => validateQueryOptions({ queryExpansion: exotic }),
      /plain object/i
    );
    assert.throws(
      () => validateQueryOptions({ graph: exotic }),
      /plain object/i
    );
  }

  assert.throws(
    () => validateQueryOptions(DOMException.prototype),
    /plain object/i
  );
  validateQueryOptions({ topK: 5, name: 'x', message: 'y', code: 1 });

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => validateQueryOptions(revoked), /plain object/i);
  assert.throws(
    () => validateQueryOptions({ queryExpansion: revoked }),
    /plain object/i
  );
  assert.throws(
    () => validateQueryOptions({ graph: revoked }),
    /plain object/i
  );
  assert.throws(() => validateQueryOptions({ requirePhrases: revoked }));

  assert.throws(
    () =>
      validateQueryOptions({
        get topK() {
          throw new Error('topK boom');
        },
      }),
    /failed to read options\.topK/
  );
});

test('query and queryWithPlan snapshot options once to prevent TOCTOU bypasses and plan divergence', async () => {
  const bytes = await buildPack([
    { id: 'doc-1', namespace: 'ns1', text: 'alpha refund policy details' },
    { id: 'doc-2', namespace: 'ns2', text: 'alpha shipping policy details' },
  ]);
  const pack = await mountPack({ src: bytes });

  let topKCalls = 0;
  const topKRes = query(pack, 'alpha', {
    get topK() {
      topKCalls += 1;
      return topKCalls === 1 ? 2 : -1;
    },
  });
  assert.equal(topKCalls, 1);
  assert.equal(topKRes.length, 2);

  let nsCalls = 0;
  const nsRes = query(pack, 'alpha', {
    get namespace() {
      nsCalls += 1;
      return nsCalls === 1 ? 'ns1' : 123;
    },
  });
  assert.equal(nsCalls, 1);
  assert.equal(nsRes.length, 1);
  assert.equal(nsRes[0]?.namespace, 'ns1');

  let sparseNsCalls = 0;
  const sparseNsRes = query(pack, 'alpha', {
    get namespace() {
      sparseNsCalls += 1;
      return sparseNsCalls === 1 ? ['ns1'] : new Array(10_000_000);
    },
  });
  assert.equal(sparseNsCalls, 1);
  assert.equal(sparseNsRes.length, 1);
  assert.equal(sparseNsRes[0]?.namespace, 'ns1');

  let planNsCalls = 0;
  let planTopKCalls = 0;
  const planRes = queryWithPlan(pack, 'alpha', {
    get topK() {
      planTopKCalls += 1;
      return planTopKCalls === 1 ? 2 : -999;
    },
    get namespace() {
      planNsCalls += 1;
      return planNsCalls === 1 ? 'ns1' : 'ns2';
    },
  });
  assert.equal(planTopKCalls, 1);
  assert.equal(planNsCalls, 1);
  assert.deepEqual(planRes.plan.scope.namespace, ['ns1']);
  assert.equal(planRes.hits.length, 1);
  assert.equal(planRes.hits[0]?.namespace, 'ns1');
});

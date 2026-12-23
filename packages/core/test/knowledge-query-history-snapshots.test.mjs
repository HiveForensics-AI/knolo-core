import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

function makeArgumentsObject() {
  return (function () {
    return arguments;
  })();
}

function stripProto(value) {
  Object.setPrototypeOf(value, Object.prototype);
  return value;
}

function sampleResult() {
  const plan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'source',
    filters: [{ field: 'id', op: '=', value: 'doc-1' }],
    search: null,
    limit: 5,
    orderBy: { field: 'id', direction: 'asc' },
    joins: [{ kind: 'chunk', leftField: 'id', rightField: 'sourceId' }],
    textQuery: {
      mode: 'all',
      rank: 'relevance',
      terms: [{ text: 'knolo', phrase: false }],
    },
  };
  return {
    version: 1,
    stateRoot: `sha256-${'a'.repeat(64)}`,
    plan,
    planRoot: digestDomain('query-plan', canonicalCbor(plan)),
    resultRoot: `sha256-${'b'.repeat(64)}`,
    hits: [],
  };
}

function onceGetterObject(source, counts) {
  const out = {};
  for (const [key, value] of Object.entries(source)) {
    counts[key] = 0;
    Object.defineProperty(out, key, {
      enumerable: true,
      configurable: true,
      get() {
        counts[key] += 1;
        if (counts[key] > 1) {
          throw new Error(`property ${key} must be read at most once`);
        }
        return value;
      },
    });
  }
  return out;
}

test('V5 query history verify, append, and serialize snapshot inputs once against getter TOCTOU', () => {
  const base = sampleResult();
  const planCounts = {};
  const resultCounts = {};
  const oneShotPlan = onceGetterObject(base.plan, planCounts);
  const oneShotResult = onceGetterObject(
    { ...base, plan: oneShotPlan },
    resultCounts
  );

  const empty = createKnowledgeQueryHistoryV5();
  const h1 = appendKnowledgeQueryHistoryV5(empty, oneShotResult, 10);
  for (const key of [
    'version',
    'stateRoot',
    'planRoot',
    'resultRoot',
    'plan',
  ]) {
    assert.equal(resultCounts[key], 1);
  }
  for (const key of [
    'version',
    'source',
    'kind',
    'filters',
    'search',
    'limit',
  ]) {
    assert.equal(planCounts[key], 1);
  }

  // Verify-then-serialize must never re-read history or entry getters after validation.
  const entryCounts = {};
  const historyCounts = {};
  const oneShotEntry = onceGetterObject(h1.entries[0], entryCounts);
  const oneShotHistory = onceGetterObject(
    { ...h1, entries: [oneShotEntry] },
    historyCounts
  );
  const serialized = serializeKnowledgeQueryHistoryV1(oneShotHistory);
  assert.equal(historyCounts.entries, 1);
  assert.equal(historyCounts.historyRoot, 1);
  assert.equal(entryCounts.at, 1);
  assert.equal(entryCounts.plan, 1);
  assert.equal(entryCounts.entryRoot, 1);

  // Verify-then-append must not re-read history.entries after verification.
  const appendCounts = {};
  const oneShotHistoryForAppend = onceGetterObject(h1, appendCounts);
  const h2 = appendKnowledgeQueryHistoryV5(oneShotHistoryForAppend, base, 20);
  assert.equal(appendCounts.entries, 1);
  assert.equal(h2.entries.length, 2);

  const restored = deserializeKnowledgeQueryHistoryV1(serialized);
  assert.deepEqual(restored, h1);
});

test('deserializeKnowledgeQueryHistoryV1 uses intrinsic Uint8Array slots and rejects spoofed or detached buffers', () => {
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    sampleResult(),
    10
  );
  const encoded = serializeKnowledgeQueryHistoryV1(history);

  // Cross-realm Uint8Array must be accepted.
  const crossRealm = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(encoded),
  });
  assert.deepEqual(deserializeKnowledgeQueryHistoryV1(crossRealm), history);

  // Subarray with non-zero byteOffset must decode the exact slice.
  const padded = new Uint8Array(encoded.length + 6);
  padded.set(encoded, 3);
  const sub = padded.subarray(3, 3 + encoded.length);
  assert.deepEqual(deserializeKnowledgeQueryHistoryV1(sub), history);

  // Prototype-spoofed Uint8Array must fail closed.
  const spoofed = Object.create(Uint8Array.prototype);
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(spoofed),
    /Uint8Array|Malformed/i
  );

  // Non-Uint8Array TypedArray must fail closed.
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(new Uint16Array(4)),
    /Uint8Array|Malformed/i
  );

  // Detached Uint8Array must fail closed.
  const backing = new ArrayBuffer(encoded.length);
  new Uint8Array(backing).set(encoded);
  const detached = new Uint8Array(backing);
  structuredClone(backing, { transfer: [backing] });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(detached),
    /Uint8Array|Malformed/i
  );
});

test('V5 query history rejects exotic built-in objects and mutating entry arrays without instanceof Error', () => {
  const empty = createKnowledgeQueryHistoryV5();
  const base = sampleResult();
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exotics = [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('boom'),
    vm.runInNewContext('new Error("cross")'),
    rejected,
    makeArgumentsObject(),
    stripProto(new Map()),
    stripProto(new Error('stripped')),
    stripProto(vm.runInNewContext('new Error("stripped-cross")')),
    Object.defineProperty({ ...empty }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exotics) {
    assert.throws(() => verifyKnowledgeQueryHistoryV5(exotic), /Malformed/i);
    assert.throws(
      () => appendKnowledgeQueryHistoryV5(empty, exotic, 10),
      /Malformed/i
    );
  }

  // Mutating entries array length during verification must fail closed.
  const valid = appendKnowledgeQueryHistoryV5(empty, base, 10);
  const mutatingEntries = [
    {
      ...valid.entries[0],
      get version() {
        mutatingEntries.push(valid.entries[0]);
        return 1;
      },
    },
  ];
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...valid, entries: mutatingEntries }),
    /Malformed/i
  );
});

function strippedWeak(extra = {}) {
  return [new WeakRef({}), new FinalizationRegistry(() => {})].map((value) =>
    Object.assign(Object.setPrototypeOf(value, Object.prototype), extra)
  );
}

function revokedProxy() {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

test('rejects prototype-stripped weak built-ins and revoked proxies', () => {
  for (const bad of [
    ...strippedWeak(createKnowledgeQueryHistoryV5()),
    revokedProxy(),
  ]) {
    assert.throws(
      () => verifyKnowledgeQueryHistoryV5(bad),
      /Malformed V5 query history/
    );
  }
});

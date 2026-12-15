import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  snapshotPlanV1,
  snapshotRecordOnceV1,
  textQueryViolationV1,
} from '../dist/knowledge_query_v5.js';

import {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  textQueryMatcherOfV1,
  verifyKnowledgeAuthorizationResultV5,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
  verifyKnoloReceiptBundleV1,
  canonicalCbor,
  digestDomain,
  parseKnowledgeQueryV5,
} from '../dist/index.js';

// Round 8: one test per round 7 review finding. "A" is the first review,
// "B" the second. Negative tests also check that no caller code ran.

const V2 = 'unicode-nfkc-v2';
const MALFORMED = 'Malformed';
const encoder = new TextEncoder();
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};
const image = createKnowledgeImageV5({
  actor: 'r8',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Le cafe ouvre. cafeteria'),
      meta: { name: 'a', path: 'a.md' },
    },
  ],
});
const planOf = (extra = {}) => ({
  version: 1,
  source: 'knowledge-image-v5',
  kind: 'chunk',
  filters: [],
  search: null,
  limit: 10,
  textQuery: {
    mode: 'any',
    rank: 'id',
    terms: [{ text: 'cafe', phrase: false }],
  },
  ...extra,
});
const snap = (value) => snapshotPlanV1(value, MALFORMED);
const throwsMalformed = (fn, label) =>
  assert.throws(fn, (error) => error.message === MALFORMED, label);
const nest = (depth) => {
  let value = 1;
  for (let index = 0; index < depth; index++) value = { a: value };
  return value;
};
const historyOf = (result) =>
  appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), result, 1);
// Defines a property on a built-in prototype for the duration of fn.
function withPolluted(target, key, descriptor, fn) {
  const saved = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  try {
    return fn();
  } finally {
    if (saved) Object.defineProperty(target, key, saved);
    else delete target[key];
  }
}

const nestOn = (depth, leaf) => {
  let value = leaf;
  for (let index = 0; index < depth; index++) value = { a: value };
  return value;
};
const PLAN_MESSAGE =
  'V5 query plan must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';
const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
// A redacted query receipt bundle; v2 uses unicode-nfkc-v2, v1 legacy-v1.
const bundleOf = (v2 = true) => {
  const queryResult = queryKnowledgeImageV5(image, {
    version: v2 ? 2 : 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: {
      mode: 'all',
      terms: [{ text: 'cafe', phrase: false }],
      rank: 'relevance',
      ...(v2 ? { matcher: V2 } : {}),
    },
  });
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const type = v2 ? 'openclaw-knolo-query-v2' : 'openclaw-knolo-query-v1';
  return {
    version: 'knolo-receipt-bundle-v1',
    type,
    pack: { byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: { caller: true },
    receipt: {
      version: type,
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-12T00:00:00.000Z',
      imageId: 'menu',
      byteSha256,
      stateRoot: image.stateRoot,
      query: 'cafe',
      match: authorization.allowedHits.length ? 'all' : 'none',
      hitCount: authorization.allowedHits.length,
      queryResult,
      authorization,
      returned: [],
    },
  };
};
// A query result for history whose roots match its plan, without running it.
const resultFor = (plan) => ({
  version: 1,
  stateRoot: image.stateRoot,
  plan,
  planRoot: digestDomain('query-plan', canonicalCbor(plan)),
  hits: [],
  resultRoot: image.stateRoot,
});
// Defines several properties on a prototype for the duration of fn.
function withManyPolluted(target, entries, fn) {
  if (entries.length === 0) return fn();
  const [[key, descriptor], ...rest] = entries;
  return withPolluted(target, key, descriptor, () =>
    withManyPolluted(target, rest, fn)
  );
}

test('r8 A-B1: the snapshot reads no field of Object.prototype, even for its own bookkeeping', () => {
  let calls = 0;
  const keys = ['planMalformed', 'role', 'visits', 'copies', 'heights'];
  const counting = {
    get() {
      calls++;
      return undefined;
    },
  };
  const throwing = {
    get() {
      calls++;
      throw new Error('inherited getter ran');
    },
  };
  for (const descriptor of [counting, throwing]) {
    const entries = keys.map((key) => [key, descriptor]);
    withManyPolluted(Object.prototype, entries, () => {
      const copy = snap(planOf({ extra: { a: [1, { b: 2 }], c: { d: [3] } } }));
      assert.equal(copy.extra.a[1].b, 2);
      const result = queryKnowledgeImageV5(image, planOf());
      snapshotRecordOnceV1(result, MALFORMED, {
        role: 'result',
        planMalformed: 'plan',
      });
      verifyKnowledgeQueryResultV5(image, result);
      verifyKnowledgeQueryHistoryV5(historyOf(result));
    });
  }
  assert.equal(calls, 0);
});

test('r8 A-M1: a Proxy around a typed array is checked by the prototype its trap reports', () => {
  const view = new Uint8Array([5]);
  Object.setPrototypeOf(view, null);
  // A view that is not a Proxy is rejected even with a replaced prototype.
  throwsMalformed(() => snap(planOf({ extra: view })), 'direct view');
  // ArrayBuffer.isView does not look through a Proxy: with a null prototype
  // it is copied as a record of its own data properties (documented).
  const copy = snap(planOf({ extra: new Proxy(view, {}) }));
  assert.equal(Object.getPrototypeOf(copy.extra), null);
  assert.deepEqual(Object.keys(copy.extra), ['0']);
  assert.equal(copy.extra[0], 5);
  // With its own prototype it is rejected, Proxy or not.
  throwsMalformed(
    () => snap(planOf({ extra: new Proxy(new Uint8Array([5]), {}) })),
    'proxy with its prototype'
  );
});

test('r8 A-M2: for a Proxy over a plain target, its traps run at most once per key; no get, has, set or define trap runs (r9: not a bound for nested Proxies)', () => {
  const counts = {};
  const traps = [
    'get',
    'has',
    'set',
    'defineProperty',
    'deleteProperty',
    'getPrototypeOf',
    'setPrototypeOf',
    'ownKeys',
    'getOwnPropertyDescriptor',
    'isExtensible',
    'preventExtensions',
  ];
  const watch = (name, target) => {
    const handler = {};
    for (const trap of traps)
      handler[trap] = (...args) => {
        const key =
          trap === 'getOwnPropertyDescriptor'
            ? trap + ':' + String(args[1])
            : trap;
        counts[name + '.' + key] = (counts[name + '.' + key] ?? 0) + 1;
        return Reflect[trap](...args);
      };
    return new Proxy(target, handler);
  };
  const record = watch('record', { a: 1, b: { c: 2 } });
  const list = watch('list', [1, 2]);
  // The record is reached twice: it is still inspected once.
  const copy = snap(planOf({ extra: { record, again: record, list } }));
  assert.equal(copy.extra.record.b.c, 2);
  assert.equal(copy.extra.again, copy.extra.record);
  assert.deepEqual(copy.extra.list, [1, 2]);
  assert.deepEqual(counts, {
    'record.getPrototypeOf': 1,
    'record.ownKeys': 1,
    'record.getOwnPropertyDescriptor:a': 1,
    'record.getOwnPropertyDescriptor:b': 1,
    'list.getPrototypeOf': 1,
    'list.ownKeys': 1,
    'list.getOwnPropertyDescriptor:length': 1,
    'list.getOwnPropertyDescriptor:0': 1,
    'list.getOwnPropertyDescriptor:1': 1,
  });
  // The engine reads what a trap returns: a descriptor object that is itself
  // a Proxy is read by the engine, not by the snapshot (documented limit).
  let reads = 0;
  const tricky = new Proxy(
    { a: 1 },
    {
      getOwnPropertyDescriptor(target, key) {
        return new Proxy(Reflect.getOwnPropertyDescriptor(target, key), {
          get(descriptor, field, receiver) {
            reads++;
            return Reflect.get(descriptor, field, receiver);
          },
        });
      },
    }
  );
  assert.equal(snap(planOf({ extra: tricky })).extra.a, 1);
  assert.ok(reads > 0);
});

test('r8 A-M3 / B-M1 / B-m4: nesting is bounded on every path, shared objects included, whatever the key order', () => {
  // A chain whose every node is also listed: each node is copied once, but
  // the last one sits more than 1,024 objects deep.
  let node = { leaf: 1 };
  const list = [node];
  for (let index = 0; index < 1100; index++) {
    node = { next: node };
    list.push(node);
  }
  throwsMalformed(() => snapshotRecordOnceV1({ list }, MALFORMED), 'chain');
  // The same graph in both key orders gives the same answer.
  const deep = nest(1000);
  const chain = nestOn(1000, deep);
  throwsMalformed(
    () => snapshotRecordOnceV1({ first: deep, second: chain }, MALFORMED),
    'shallow first'
  );
  throwsMalformed(
    () => snapshotRecordOnceV1({ second: chain, first: deep }, MALFORMED),
    'deep first'
  );
  const ok = nest(400);
  const okChain = nestOn(400, ok);
  for (const value of [
    { first: ok, second: okChain },
    { second: okChain, first: ok },
  ]) {
    const copy = snapshotRecordOnceV1(value, MALFORMED);
    let inner = copy.second;
    for (let index = 0; index < 400; index++) inner = inner.a;
    assert.equal(inner, copy.first);
  }
  // A long chain of shared chains is rejected, not copied 100,000 deep.
  let current = { leaf: 1 };
  const huge = {};
  for (let index = 0; index < 100; index++) {
    current = nestOn(1000, current);
    huge['k' + index] = current;
  }
  throwsMalformed(() => snapshotRecordOnceV1(huge, MALFORMED), 'huge chain');
  // The limit counts objects on a path, the root included: 1,024 pass.
  assert.doesNotThrow(() => snapshotRecordOnceV1(nest(1024), MALFORMED));
  throwsMalformed(() => snapshotRecordOnceV1(nest(1025), MALFORMED), '1025');
  // A deep and wide shared graph (2^1000 paths) is copied in linear time.
  const ladder = (depth) => {
    let level = { end: true };
    for (let index = 1; index < depth; index++) level = { l: level, r: level };
    return level;
  };
  const started = performance.now();
  const copy = snapshotRecordOnceV1(ladder(1024), MALFORMED);
  assert.equal(copy.l, copy.r);
  throwsMalformed(
    () => snapshotRecordOnceV1(ladder(1025), MALFORMED),
    'ladder'
  );
  assert.ok(performance.now() - started < 2000);
});

test('r8 A-M4 / B-B2: a replaced array iterator cannot skip a redacted field', () => {
  const bundle = bundleOf();
  assert.equal(verifyKnoloReceiptBundleV1(bundle, image.bytes).ok, true);
  const leaked = {
    ...bundle,
    receipt: { ...bundle.receipt, caller: { agentId: 'secret' } },
  };
  const original = Array.prototype[Symbol.iterator];
  Array.prototype[Symbol.iterator] = function* () {
    if (this.length > 0 && this[0] === 'caller') return;
    yield* Reflect.apply(original, this, []);
  };
  try {
    assert.throws(
      () => verifyKnoloReceiptBundleV1(leaked, image.bytes),
      /^Error: Redacted query receipt still contains caller\.$/
    );
  } finally {
    Array.prototype[Symbol.iterator] = original;
  }
});

test('r8 A-M5 / B-M3: textQueryViolationV1 reads terms from own descriptors without a matcher too', () => {
  let calls = 0;
  const terms = [];
  Object.defineProperty(terms, '0', {
    enumerable: true,
    get() {
      calls++;
      return { text: 'cafe', phrase: false };
    },
  });
  assert.equal(
    textQueryViolationV1({ mode: 'any', rank: 'id', terms }),
    'Malformed V5 text query term.'
  );
  // A hole is not filled from Array.prototype.
  const sparse = new Array(1);
  withPolluted(
    Array.prototype,
    '0',
    { value: { text: 'cafe', phrase: false } },
    () =>
      assert.equal(
        textQueryViolationV1({ mode: 'any', rank: 'id', terms: sparse }),
        'Malformed V5 text query term.'
      )
  );
  // A Proxy over terms: no get trap runs.
  const proxied = new Proxy([{ text: 'cafe', phrase: false }], {
    get() {
      calls++;
      return undefined;
    },
  });
  assert.equal(
    textQueryViolationV1({ mode: 'any', rank: 'id', terms: proxied }),
    undefined
  );
  assert.equal(calls, 0);
});

test('r8 A-M6: a plan written in EQL goes through the snapshot', () => {
  const expression = 'FROM chunk SEARCH "cafe"';
  const before = queryKnowledgeImageV5(image, expression);
  let calls = 0;
  const after = withPolluted(
    Object.prototype,
    'textQuery',
    {
      get() {
        calls++;
        return {
          mode: 'any',
          rank: 'id',
          terms: [{ text: 'x', phrase: false }],
        };
      },
    },
    () => queryKnowledgeImageV5(image, expression)
  );
  assert.equal(calls, 0);
  assert.equal(after.planRoot, before.planRoot);
  assert.equal(after.resultRoot, before.resultRoot);
  // result.plan stays the parser's plan, as on main.
  assert.deepEqual(after.plan, parseKnowledgeQueryV5(expression));
  assert.equal(Object.getPrototypeOf(after.plan), Object.prototype);
});

test('r8 A-m1 / B-M4: a plan error inside a query result keeps the plan message', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const getterPlan = planOf();
  Object.defineProperty(getterPlan, 'limit', {
    enumerable: true,
    get: () => 1,
  });
  const onPlanKey = { ...result };
  Object.defineProperty(onPlanKey, 'plan', {
    enumerable: true,
    get() {
      throw new Error('must never run');
    },
  });
  for (const bad of [{ ...result, plan: getterPlan }, onPlanKey]) {
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, bad),
      (error) => error.message === PLAN_MESSAGE
    );
    assert.throws(
      () =>
        evaluateKnowledgeQueryPolicyV5(
          image,
          bad,
          policy,
          'box:reader',
          'query'
        ),
      (error) => error.message === PLAN_MESSAGE
    );
    assert.throws(
      () => historyOf(bad),
      (error) => error.message === 'Malformed V5 query history plan.'
    );
  }
});

test('r8 A-m2 / B-M4: falsy joins are accepted; since r9, wrong-shaped filters and joins are rejected by the query', () => {
  for (const joins of [null, false, 0, '']) {
    const result = queryKnowledgeImageV5(image, planOf({ joins }));
    assert.doesNotThrow(() => historyOf(result));
  }
  // r9: the query checks the shape of filters and joins before it runs, so
  // a filters or joins record is rejected even when no object has the kind.
  assert.throws(
    () =>
      queryKnowledgeImageV5(
        image,
        planOf({ kind: 'absent', filters: {}, joins: {} })
      ),
    /Malformed V5 query plan\./
  );
  // A string is EQL, not a snapshot input.
  assert.doesNotThrow(() => queryKnowledgeImageV5(image, 'FROM chunk'));
});

test('r8 A-m3 / B-m3: no unused import or function is left', () => {
  const source = readFileSync(
    new URL('../src/knowledge_query_v5.ts', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('textQueryHasMatcher'), false);
  assert.equal(/^\s+V5_MAX_CBOR_DEPTH,$/m.test(source), false);
});

test('r8 B-B1: history and policy reject arrays and primitives where records are read', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const valid = historyOf(result);
  const entry = valid.entries[0];
  // 1) An array entry: no getter of Array.prototype runs.
  let calls = 0;
  withPolluted(
    Array.prototype,
    'version',
    {
      get() {
        calls++;
        return 1;
      },
    },
    () =>
      assert.throws(() =>
        verifyKnowledgeQueryHistoryV5({
          version: 1,
          entries: [[]],
          historyRoot: valid.historyRoot,
        })
      )
  );
  assert.equal(calls, 0);
  // 2) An entry forged on Array.prototype is not accepted or serialized.
  const fields = [
    'version',
    'sequence',
    'at',
    'stateRoot',
    'planRoot',
    'resultRoot',
    'entryRoot',
    'plan',
  ].map((key) => [key, { value: entry[key], writable: true }]);
  withManyPolluted(Array.prototype, fields, () => {
    const forged = {
      version: 1,
      entries: [[]],
      historyRoot: valid.historyRoot,
    };
    assert.throws(() => verifyKnowledgeQueryHistoryV5(forged));
    assert.throws(() => serializeKnowledgeQueryHistoryV1(forged));
  });
  // 3) Plan parts that must be records.
  const plain = { ...result.plan };
  const cases = [
    [
      { ...plain, orderBy: [] },
      Array.prototype,
      { field: { value: 'id' }, direction: { value: 'asc' } },
      'Malformed V5 query history ordering.',
    ],
    [
      { ...plain, orderBy: 1 },
      Number.prototype,
      { field: { value: 'id' }, direction: { value: 'asc' } },
      'Malformed V5 query history ordering.',
    ],
    [
      { ...plain, filters: [[]] },
      Array.prototype,
      {
        field: { value: 'kind' },
        op: { value: '=' },
        value: { value: 'chunk' },
      },
      'Malformed V5 query history filter.',
    ],
    [
      { ...plain, joins: [[]] },
      Array.prototype,
      {
        kind: { value: null },
        leftField: { value: 'id' },
        rightField: { value: 'id' },
      },
      'Malformed V5 query history joins.',
    ],
  ];
  for (const [plan, target, pollution, message] of cases) {
    const forgedResult = resultFor(plan);
    withManyPolluted(target, Object.entries(pollution), () =>
      assert.throws(
        () => historyOf(forgedResult),
        (error) => error.message === message,
        message
      )
    );
  }
  // 4) A policy rule that is an array is rejected, even if Array.prototype
  // carries the fields of a committed rule.
  const [first, second] = policy.rules;
  const ruleFields = Object.entries(first).map(([key, value]) => [
    key,
    { value },
  ]);
  withManyPolluted(Array.prototype, ruleFields, () =>
    assert.throws(
      () =>
        evaluateKnowledgeQueryPolicyV5(
          image,
          result,
          { ...policy, rules: [[], second] },
          'box:reader',
          'query'
        ),
      /^Error: Invalid V5 policy rule\.$/
    )
  );
});

test('r8 B-m1: a receipt query result that is not a record gets an enumerable message from the replay', () => {
  const bundle = bundleOf(false);
  assert.equal(verifyKnoloReceiptBundleV1(bundle, image.bytes).ok, true);
  for (const queryResult of [null, 5, 'x']) {
    assert.throws(
      () =>
        verifyKnoloReceiptBundleV1(
          { ...bundle, receipt: { ...bundle.receipt, queryResult } },
          image.bytes
        ),
      (error) =>
        error.message ===
        'Receipt bundle query result mismatch: V5 query result must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.'
    );
  }
});

test('r8 B-m2: the receipt version check and history decoding read only own fields', () => {
  const bundle = bundleOf();
  let calls = 0;
  const badPlan = {
    ...bundle,
    receipt: {
      ...bundle.receipt,
      queryResult: { ...bundle.receipt.queryResult, plan: [] },
    },
  };
  withPolluted(
    Array.prototype,
    'textQuery',
    {
      get() {
        calls++;
        return { matcher: V2 };
      },
    },
    () => assert.throws(() => verifyKnoloReceiptBundleV1(badPlan, image.bytes))
  );
  assert.equal(calls, 0);
  // Decoding a unicode-nfkc-v2 history does not call Array.prototype.map on
  // its terms to rebuild them (the generic CBOR normalization of main, which
  // maps every array with normalizeCbor, is not part of this change).
  const v2Result = bundle.receipt.queryResult;
  const bytes = serializeKnowledgeQueryHistoryV1(historyOf(v2Result));
  const originalMap = Array.prototype.map;
  let termMaps = 0;
  Array.prototype.map = function (...args) {
    if (
      this.length > 0 &&
      this[0] !== null &&
      typeof this[0] === 'object' &&
      Object.hasOwn(this[0], 'phrase') &&
      args[0]?.name !== 'normalizeCbor'
    )
      termMaps++;
    return Reflect.apply(originalMap, this, args);
  };
  let decoded;
  try {
    decoded = deserializeKnowledgeQueryHistoryV1(bytes);
  } finally {
    Array.prototype.map = originalMap;
  }
  assert.equal(termMaps, 0);
  assert.equal(decoded.entries[0].plan.textQuery.terms[0].text, 'cafe');
});

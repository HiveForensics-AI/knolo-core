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
} from '../dist/index.js';

// Round 7: one test per round 6 review finding. "C" is the first review,
// "G" the second. Each negative test also checks that no caller code ran and
// that the caller object was not changed: rejection alone is not enough.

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
  actor: 'r7',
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

test('r7 C-B1 / G-B1: name and message are never read, called or converted', () => {
  let calls = 0;
  const count = () => {
    calls++;
    return 'x';
  };
  const ownName = planOf();
  Object.defineProperty(ownName, 'name', { get: count, enumerable: true });
  throwsMalformed(() => snap(ownName), 'own name getter');
  const ownMessage = planOf();
  Object.defineProperty(ownMessage, 'message', {
    get: count,
    enumerable: true,
  });
  throwsMalformed(() => snap(ownMessage), 'own message getter');
  // A data value with toString is copied, never converted.
  const converted = { toString: count, [Symbol.toPrimitive]: count };
  const withData = planOf({ name: 'n', message: { inner: 1 } });
  assert.equal(snap(withData).name, 'n');
  throwsMalformed(
    () => snap(planOf({ message: converted })),
    'message value with own functions'
  );
  // A getter inherited from Object.prototype is never read.
  for (const key of ['name', 'message']) {
    const copy = withPolluted(Object.prototype, key, { get: count }, () =>
      snap(planOf())
    );
    assert.equal(Object.hasOwn(copy, key), false);
  }
  assert.equal(calls, 0);
});

test('r7 C-B2 / G-B2: Symbol.toStringTag is never read, own or inherited', () => {
  let calls = 0;
  const own = planOf();
  Object.defineProperty(own, Symbol.toStringTag, {
    get() {
      calls++;
      return 'Object';
    },
  });
  throwsMalformed(() => snap(own), 'own toStringTag getter');
  const inherited = withPolluted(
    Object.prototype,
    Symbol.toStringTag,
    {
      get() {
        calls++;
        return 'Error';
      },
    },
    () => snap(planOf())
  );
  assert.equal(inherited.limit, 10);
  assert.equal(calls, 0);
  // A polluted tag neither rejects valid plans nor changes how a boxed
  // primitive is read: the result is the same with and without it.
  const boxed = () => Object.setPrototypeOf(new Number(42), Object.prototype);
  const plain = snapshotRecordOnceV1(boxed(), MALFORMED);
  for (const value of ['Error', 'Object', 'Number']) {
    const polluted = withPolluted(
      Object.prototype,
      Symbol.toStringTag,
      { value },
      () => {
        assert.doesNotThrow(() => queryKnowledgeImageV5(image, planOf()));
        return snapshotRecordOnceV1(boxed(), MALFORMED);
      }
    );
    assert.deepEqual(Object.keys(polluted), Object.keys(plain));
  }
});

test('r7 C-B3 / G-B4.3: a RegExp is rejected without reading or writing lastIndex', () => {
  for (const proto of [null, Object.prototype, RegExp.prototype]) {
    let conversions = 0;
    const regexp = /a*/g;
    const lastIndex = {
      valueOf() {
        conversions++;
        return 2;
      },
    };
    regexp.lastIndex = lastIndex;
    Object.setPrototypeOf(regexp, proto);
    throwsMalformed(() => snap(planOf({ extra: regexp })), 'regexp');
    assert.equal(conversions, 0);
    assert.equal(
      Object.getOwnPropertyDescriptor(regexp, 'lastIndex').value,
      lastIndex
    );
    const five = /a/g;
    five.lastIndex = 5;
    Object.setPrototypeOf(five, proto);
    throwsMalformed(() => snap(planOf({ extra: five })), 'regexp 5');
    assert.equal(Object.getOwnPropertyDescriptor(five, 'lastIndex').value, 5);
  }
});

test('r7 C-B4 / G-B4.2: a Promise is never chained and its constructor never read', async () => {
  let reads = 0;
  const withGetter = Object.setPrototypeOf(Promise.resolve(), null);
  Object.defineProperty(withGetter, 'constructor', {
    enumerable: true,
    get() {
      reads++;
      throw new Error('constructor read');
    },
  });
  throwsMalformed(() => snap(planOf({ extra: withGetter })), 'getter');
  assert.equal(reads, 0);
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const proto of [null, Object.prototype]) {
      const rejected = Promise.reject(new Error('sentinel'));
      rejected.catch(() => {});
      Object.setPrototypeOf(rejected, proto);
      // Read like a record: an empty copy, unless the runtime gave the promise
      // own symbol keys (async hooks do), which are rejected.
      if (Reflect.ownKeys(rejected).length === 0)
        assert.deepEqual(
          Object.keys(snap(planOf({ extra: rejected })).extra),
          []
        );
      else throwsMalformed(() => snap(planOf({ extra: rejected })), 'symbols');
    }
    // With its own prototype it is rejected, without being chained.
    const own = Promise.reject(new Error('sentinel'));
    own.catch(() => {});
    throwsMalformed(() => snap(planOf({ extra: own })), 'own prototype');
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.equal(unhandled.length, 0);
  // A constructor data property is an ordinary own field of the record.
  const withData = Object.setPrototypeOf(Promise.resolve(1), Object.prototype);
  withData.constructor = 1;
  if (Reflect.ownKeys(withData).length === 1)
    assert.deepEqual(
      { ...snapshotRecordOnceV1(withData, MALFORMED) },
      { constructor: 1 }
    );
  else
    throwsMalformed(() => snapshotRecordOnceV1(withData, MALFORMED), 'symbols');
});

test('r7 C-B5 / G-B3: a thrown Proxy cannot pass for a snapshot error', () => {
  let messageReads = 0;
  let trapCalls = 0;
  let leaked;
  const forged = new Proxy(
    {},
    {
      getOwnPropertyDescriptor(_target, key) {
        trapCalls++;
        leaked = key;
        return {
          value: true,
          writable: true,
          enumerable: true,
          configurable: true,
        };
      },
      get(_target, key) {
        trapCalls++;
        if (key === 'message') messageReads++;
        return 'forged';
      },
      has() {
        trapCalls++;
        return true;
      },
      getPrototypeOf() {
        trapCalls++;
        return Error.prototype;
      },
    }
  );
  const thrower = new Proxy(
    {},
    {
      ownKeys() {
        throw forged;
      },
    }
  );
  for (const run of [
    () => snap(planOf({ extra: thrower })),
    () => snap(thrower),
    () => snapshotRecordOnceV1({ nested: thrower }, MALFORMED),
  ])
    throwsMalformed(run, 'forged');
  assert.equal(messageReads, 0);
  assert.equal(trapCalls, 0);
  assert.equal(leaked, undefined);
  // The plan message is kept for a plan inside a result.
  const result = queryKnowledgeImageV5(image, planOf());
  assert.throws(
    () => historyOf({ ...result, plan: thrower }),
    /^Error: Malformed V5 query history plan\.$|Malformed V5 query history plan\./
  );
});

test('r7 C-B6 / G-B5: a replaced array iterator or array method changes nothing', () => {
  const originalIterator = Array.prototype[Symbol.iterator];
  const names = [
    'some',
    'every',
    'includes',
    'map',
    'filter',
    'forEach',
    'push',
  ];
  const saved = [];
  for (let index = 0; index < names.length; index++)
    saved[index] = Array.prototype[names[index]];
  let active = false;
  let calls = 0;
  const outcomes = {};
  const attempt = (fn) => {
    try {
      fn();
      return 'accepted';
    } catch (error) {
      return error.message;
    }
  };
  try {
    for (let index = 0; index < names.length; index++)
      Array.prototype[names[index]] = function (...args) {
        if (active) calls++;
        return Reflect.apply(saved[index], this, args);
      };
    // Shows no key at all, or only 'x', to a for...of over own keys.
    Array.prototype[Symbol.iterator] = function* () {
      if (active) calls++;
      if (active) return;
      yield* Reflect.apply(originalIterator, this, []);
    };
    const getterPlan = { ...planOf() };
    Object.defineProperty(getterPlan, 'version', {
      enumerable: true,
      get() {
        calls++;
        return 1;
      },
    });
    const symbolPlan = { ...planOf(), [Symbol('x')]: 1 };
    const named = planOf({ name: 'original', x: 1 });
    active = true;
    outcomes.copy = snap(named);
    outcomes.getter = attempt(() => snap(getterPlan));
    outcomes.symbol = attempt(() => snap(symbolPlan));
    outcomes.violation = textQueryViolationV1({
      mode: 'any',
      rank: 'id',
      matcher: V2,
      terms: [{ text: 'cafe', phrase: false, extra: 1 }],
    });
    outcomes.unknownKey = textQueryViolationV1({
      mode: 'any',
      rank: 'id',
      matcher: V2,
      terms: [{ text: 'cafe', phrase: false }],
      extra: 1,
    });
    active = false;
  } finally {
    active = false;
    Array.prototype[Symbol.iterator] = originalIterator;
    for (let index = 0; index < names.length; index++)
      Array.prototype[names[index]] = saved[index];
  }
  assert.equal(calls, 0);
  assert.equal(outcomes.copy.name, 'original');
  assert.equal(outcomes.copy.x, 1);
  assert.equal(outcomes.copy.textQuery.terms.length, 1);
  assert.equal(outcomes.getter, MALFORMED);
  assert.equal(outcomes.symbol, MALFORMED);
  assert.match(outcomes.violation, /allow only text and phrase/);
  assert.match(outcomes.unknownKey, /Unknown V5 text query key/);
});

test('r7 C-M1 / G-B4.1 / G-M1 / C-M2: objects with internal slots and a replaced prototype are read as records, slots untouched', () => {
  const makers = {
    ArrayBuffer: () => new ArrayBuffer(8),
    SharedArrayBuffer: () => new SharedArrayBuffer(8),
    WeakRef: () => new WeakRef({}),
    FinalizationRegistry: () => new FinalizationRegistry(() => {}),
    MapIterator: () => new Map([[1, 2]]).values(),
    Generator: () => (function* () {})(),
    Class: () => new (class CustomRecord {})(),
  };
  for (const [name, make] of Object.entries(makers)) {
    // With their own prototype they are rejected.
    throwsMalformed(() => snap(planOf({ extra: make() })), name + ' own');
    for (const proto of [null, Object.prototype]) {
      const value = Object.setPrototypeOf(make(), proto);
      value.limit = 10;
      const copy = snapshotRecordOnceV1(value, MALFORMED);
      // Only the own data property is copied; nothing else is kept.
      assert.deepEqual(Reflect.ownKeys(copy), ['limit'], name);
      assert.equal(Object.getPrototypeOf(copy), null);
    }
  }
  const buffer = new ArrayBuffer(4);
  new Uint8Array(buffer).set([1, 2, 3, 4]);
  Object.setPrototypeOf(buffer, null);
  snapshotRecordOnceV1(buffer, MALFORMED);
  assert.deepEqual([...new Uint8Array(buffer)], [1, 2, 3, 4]);
  // Typed arrays and DataView are still rejected with a replaced prototype.
  for (const view of [new Uint8Array(2), new DataView(new ArrayBuffer(2))]) {
    Object.setPrototypeOf(view, Object.prototype);
    throwsMalformed(() => snap(planOf({ extra: view })), 'view');
  }
});

test('r7 C-M3: a shared reference is inspected once and copied once', () => {
  let reads = 0;
  const shared = new Proxy(
    { x: 1 },
    {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'x') reads++;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }
  );
  const copy = snapshotRecordOnceV1(
    { a: shared, b: shared, c: [shared] },
    MALFORMED
  );
  assert.equal(reads, 1);
  assert.equal(copy.a, copy.b);
  assert.equal(copy.c[0], copy.a);
  assert.notEqual(copy.a, shared);
  assert.equal(copy.a.x, 1);
});

test('r7 C-M4: no Proxy get trap runs and a throwing trap rejects the value', () => {
  let gets = 0;
  const input = new Proxy(planOf(), {
    get(target, key) {
      gets++;
      throw new Error('Unexpected property read ' + String(key));
    },
  });
  const copy = snap(input);
  assert.equal(gets, 0);
  assert.equal(copy.limit, 10);
  for (const trap of [
    'ownKeys',
    'getOwnPropertyDescriptor',
    'getPrototypeOf',
  ]) {
    const bad = new Proxy(planOf(), {
      [trap]() {
        throw new Error('trap ' + trap);
      },
    });
    throwsMalformed(() => snap(bad), trap);
  }
});

test('r7 C-M5 / G-M2: built-ins replaced after import are not used by the snapshot or the textQuery checks', async () => {
  const counts = {};
  const replaced = [
    [Object, 'getOwnPropertyDescriptor'],
    [Object, 'getPrototypeOf'],
    [Object, 'defineProperty'],
    [Object, 'create'],
    [Object.prototype, 'hasOwnProperty'],
    [Reflect, 'ownKeys'],
    [Reflect, 'getOwnPropertyDescriptor'],
    [Reflect, 'getPrototypeOf'],
    [Array, 'isArray'],
    [ArrayBuffer, 'isView'],
    [Number, 'isSafeInteger'],
    [WeakMap.prototype, 'get'],
    [WeakMap.prototype, 'set'],
    [Set.prototype, 'has'],
    [RegExp.prototype, 'test'],
    [RegExp.prototype, 'exec'],
    [String.prototype, 'charCodeAt'],
  ];
  const globals = ['Set', 'WeakMap', 'String', 'Error', 'ArrayBuffer'];
  const savedProps = replaced.map(([target, key]) => target[key]);
  const savedGlobals = globals.map((key) => globalThis[key]);
  const savedCall = Function.prototype.call;
  const outcomes = [];
  try {
    replaced.forEach(([target, key], index) => {
      const original = savedProps[index];
      target[key] = function (...args) {
        counts[key] = (counts[key] ?? 0) + 1;
        return Reflect.apply(original, this, args);
      };
    });
    globals.forEach((key) => {
      globalThis[key] = function () {
        counts[key] = (counts[key] ?? 0) + 1;
        throw new TypeError('hijacked ' + key);
      };
    });
    Function.prototype.call = function (...args) {
      counts.call = (counts.call ?? 0) + 1;
      return Reflect.apply(savedCall, this, args);
    };
    const tq = {
      mode: 'any',
      rank: 'id',
      matcher: V2,
      terms: [{ text: 'caf\u00e9 \ud83d\ude00', phrase: false }],
    };
    outcomes.push(snap(planOf({ extra: [{ a: 1 }] })).extra[0].a);
    outcomes.push(
      snapshotRecordOnceV1({ hits: [{ objectId: 'x' }] }, MALFORMED).hits.length
    );
    outcomes.push(textQueryMatcherOfV1(tq));
    outcomes.push(textQueryViolationV1(tq));
    outcomes.push(
      textQueryViolationV1({
        ...tq,
        terms: [{ text: '\ud800', phrase: false }],
      })
    );
    try {
      snap({
        ...planOf(),
        get limit() {
          return 1;
        },
      });
      outcomes.push('accepted');
    } catch (error) {
      outcomes.push(
        error instanceof savedGlobals[3] ? error.message : 'not an Error'
      );
    }
  } finally {
    Function.prototype.call = savedCall;
    replaced.forEach(([target, key], index) => {
      target[key] = savedProps[index];
    });
    globals.forEach((key, index) => {
      globalThis[key] = savedGlobals[index];
    });
  }
  assert.deepEqual(counts, {});
  assert.deepEqual(outcomes, [
    1,
    1,
    V2,
    undefined,
    'unicode-nfkc-v2 text query terms must be well-formed UTF-16.',
    MALFORMED,
  ]);
});

test('r7 C-M6 / G-B6: each envelope keeps main depth budget and the round trips hold', () => {
  const outcome = (fn) => {
    try {
      fn();
      return true;
    } catch {
      return false;
    }
  };
  const accepted = { query: [], append: [], policy: [] };
  for (let depth = 24; depth <= 33; depth++) {
    const plan = planOf({ extra: nest(depth) });
    let result;
    if (!outcome(() => (result = queryKnowledgeImageV5(image, plan)))) continue;
    accepted.query.push(depth);
    assert.ok(
      outcome(() => verifyKnowledgeQueryResultV5(image, result)),
      'verify result ' + depth
    );
    let history;
    if (outcome(() => (history = historyOf(result)))) {
      accepted.append.push(depth);
      // append -> verify, and serialize -> deserialize when it serializes.
      assert.ok(
        outcome(() => verifyKnowledgeQueryHistoryV5(history)),
        'history ' + depth
      );
      const appended = appendKnowledgeQueryHistoryV5(history, result, 2);
      assert.ok(
        outcome(() => verifyKnowledgeQueryHistoryV5(appended)),
        'second ' + depth
      );
      // serialize -> deserialize is not asserted: main's deserializer keeps
      // only known plan keys, so a plan with an extra key does not round-trip
      // through bytes on main either.
      assert.ok(
        outcome(() => serializeKnowledgeQueryHistoryV1(history)),
        'serialize ' + depth
      );
    }
    let authorization;
    if (
      outcome(
        () =>
          (authorization = evaluateKnowledgeQueryPolicyV5(
            image,
            result,
            policy,
            'box:reader'
          ))
      )
    ) {
      accepted.policy.push(depth);
      // evaluatePolicy -> verifyAuthorization.
      assert.ok(
        outcome(() =>
          verifyKnowledgeAuthorizationResultV5(
            image,
            result,
            policy,
            authorization
          )
        ),
        'authorization ' + depth
      );
    }
  }
  // The limits measured on main 5ef4042 with the same plans: canonical CBOR
  // encodes the plan at depth 1 for the query and at depth 4 inside the
  // history root.
  assert.deepEqual(accepted.query, [24, 25, 26, 27, 28, 29, 30, 31]);
  assert.deepEqual(accepted.append, [24, 25, 26, 27, 28]);
  assert.deepEqual(accepted.policy, accepted.query);
});

test('r7 G-B6: a receipt bundle verifies exactly when its query result does, at every plan depth', () => {
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const bundleOf = (extra) => {
    const queryResult = queryKnowledgeImageV5(image, {
      version: 2,
      source: 'knowledge-image-v5',
      kind: 'chunk',
      filters: [],
      search: null,
      limit: 8,
      textQuery: {
        mode: 'all',
        terms: [{ text: 'cafe', phrase: false }],
        rank: 'relevance',
        matcher: V2,
      },
      ...extra,
    });
    const authorization = evaluateKnowledgeQueryPolicyV5(
      image,
      queryResult,
      policy,
      'box:reader',
      'query'
    );
    return {
      version: 'knolo-receipt-bundle-v1',
      type: 'openclaw-knolo-query-v2',
      pack: { byteSha256, stateRoot: image.stateRoot },
      principal: 'box:reader',
      policy,
      redacted: { caller: true },
      receipt: {
        version: 'openclaw-knolo-query-v2',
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
  assert.equal(verifyKnoloReceiptBundleV1(bundleOf({}), image.bytes).ok, true);
  const verified = [];
  for (let depth = 24; depth <= 31; depth++) {
    const bundle = bundleOf({ extra: nest(depth) });
    assert.doesNotThrow(() =>
      verifyKnowledgeQueryResultV5(image, bundle.receipt.queryResult)
    );
    assert.doesNotThrow(
      () => verifyKnoloReceiptBundleV1(bundle, image.bytes),
      'bundle ' + depth
    );
    verified.push(depth);
  }
  // Up to 31, as for the query itself (round 6 stopped at 28).
  assert.equal(verified.length, 8);
  // The snapshot guard is far above any envelope: only canonical CBOR decides.
  assert.doesNotThrow(() => snapshotRecordOnceV1(nest(1000), MALFORMED));
  throwsMalformed(() => snapshotRecordOnceV1(nest(1100), MALFORMED), 'guard');
});

test('r7 G-M3: falsy orderBy and joins are handled the same by the query and the history', () => {
  for (const key of ['orderBy', 'joins']) {
    // An own key holding undefined is not canonical CBOR (a TypeError on main
    // too), so it is not listed.
    for (const value of [null, false, 0, '']) {
      const result = queryKnowledgeImageV5(image, planOf({ [key]: value }));
      assert.doesNotThrow(() => historyOf(result), key + ' ' + String(value));
    }
    // NaN is not canonical CBOR: both reject it, at encoding.
    assert.throws(() => queryKnowledgeImageV5(image, planOf({ [key]: NaN })));
  }
  const result = queryKnowledgeImageV5(image, planOf());
  const nanPlan = { ...result.plan, orderBy: NaN };
  assert.throws(() => historyOf({ ...result, plan: nanPlan }));
});

test('r7 C-m1: the prototype of each object is read once', () => {
  let reads = 0;
  const handler = {
    getPrototypeOf(target) {
      reads++;
      return Reflect.getPrototypeOf(target);
    },
  };
  snap(new Proxy(planOf(), handler));
  assert.equal(reads, 1);
  reads = 0;
  snapshotRecordOnceV1(new Proxy({ a: 1 }, handler), MALFORMED);
  assert.equal(reads, 1);
});

test('r7 C-m2 / G-m1 / G-m2: no dead DataView tag, unused capture or side-effecting brand check is left', () => {
  const source = readFileSync(
    new URL('../src/knowledge_query_v5.ts', import.meta.url),
    'utf8'
  );
  for (const name of [
    'dataViewTag',
    'typedArrayTag',
    'objectFreeze',
    'errorToString',
    'objectToString',
    'regexpExec',
    'promiseThen',
    'functionHasInstance',
    'brandCheckFailsV1',
    'SNAPSHOT_ERROR_V1',
  ])
    assert.equal(source.includes(name), false, name);
});

test('r7 C-m3: plain records are copied without per-object exceptions', () => {
  const records = Array.from({ length: 50_000 }, (_, index) => ({ index }));
  const started = performance.now();
  const copy = snapshotRecordOnceV1({ records }, MALFORMED);
  const elapsed = performance.now() - started;
  assert.equal(copy.records.length, 50_000);
  // Generous bound: round 6 spent about 2.4 microseconds per failed brand
  // check, about 10 per record; round 7 runs none.
  assert.ok(elapsed < 2000, String(elapsed));
});

test('r7 C-m4 / G-m3: messages say enumerable everywhere; resource limits are documented rejections', () => {
  const message =
    /must be a plain object whose own keys are enumerable data properties and whose accessors are rejected\./;
  assert.throws(() => queryKnowledgeImageV5(image, null), message);
  assert.throws(() => verifyKnowledgeQueryResultV5(image, null), message);
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, null, policy, 'box:reader'),
    message
  );
  const result = queryKnowledgeImageV5(image, planOf());
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, result, null, 'box:reader'),
    /V5 policy must be a plain object whose own keys are enumerable data properties/
  );
  assert.throws(
    () => verifyKnowledgeAuthorizationResultV5(image, result, policy, 7),
    /V5 authorization result must be a plain object whose own keys are enumerable data properties/
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1('x', image.bytes),
    /Receipt bundle must be a plain object whose own keys are enumerable data properties/
  );
  // More than 1,000,000 object references is rejected, even if plain.
  const items = Array.from({ length: 1_000_001 }, () => ({}));
  throwsMalformed(() => snapshotRecordOnceV1({ items }, MALFORMED), 'visits');
});

test('r7 G-m4: a shared DAG is copied in time linear in its references', () => {
  let node = { leaf: 1 };
  for (let level = 0; level < 40; level++) node = { a: node, b: node };
  const copy = snapshotRecordOnceV1({ root: node }, MALFORMED);
  let walk = copy.root;
  for (let level = 0; level < 40; level++) {
    assert.equal(walk.a, walk.b);
    walk = walk.a;
  }
  assert.equal(walk.leaf, 1);
});

test('r7 (own pass): textQueryViolationV1 never calls an accessor, with or without a matcher', () => {
  let calls = 0;
  for (const matcher of [undefined, V2]) {
    const textQuery = {
      rank: 'id',
      terms: [{ text: 'cafe', phrase: false }],
      ...(matcher ? { matcher } : {}),
    };
    Object.defineProperty(textQuery, 'mode', {
      enumerable: true,
      get() {
        calls++;
        return 'any';
      },
    });
    assert.notEqual(textQueryViolationV1(textQuery), undefined);
  }
  assert.equal(calls, 0);
});

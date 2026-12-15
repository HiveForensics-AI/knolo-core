import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  jsonTextV1,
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

// Round 9: one test per round 8 review finding, plus the r9 sweep. "A" is
// the first review, "B" the second. Negative tests also check that no
// polluted prototype field was read and no inherited setter ran.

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
  actor: 'r9',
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

// A plan without textQuery.
const barePlan = () => {
  const { textQuery: _unused, ...rest } = planOf();
  return rest;
};
const counter = () => {
  const box = { calls: 0 };
  box.get = function () {
    box.calls++;
    return undefined;
  };
  return box;
};
const getterOf = (box) => ({ get: box.get });
const RESULT_MESSAGE =
  'V5 query result must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';
const legacyPlan = (terms) => ({
  version: 1,
  source: 'knowledge-image-v5',
  kind: 'chunk',
  filters: [],
  search: null,
  limit: 8,
  textQuery: { mode: 'any', terms, rank: 'id' },
});
// A redacted v1 bundle for any legacy plan and query text.
const legacyBundleOf = (plan, query) => {
  const bundle = bundleOf(false);
  const queryResult = queryKnowledgeImageV5(image, plan);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  return {
    ...bundle,
    receipt: {
      ...bundle.receipt,
      query,
      match: authorization.allowedHits.length ? 'any' : 'none',
      hitCount: authorization.allowedHits.length,
      queryResult,
      authorization,
    },
  };
};

test('r9 A-B1 / B-B2: a bundle policy that is not a record is rejected before any field is read', () => {
  const bundle = bundleOf(false);
  for (const [bad, proto] of [
    [[], Array.prototype],
    [1, Number.prototype],
    ['x', String.prototype],
    [true, Boolean.prototype],
  ]) {
    const box = counter();
    withManyPolluted(
      proto,
      [
        ['rules', getterOf(box)],
        ['version', getterOf(box)],
        ['default', getterOf(box)],
      ],
      () =>
        assert.throws(
          () =>
            verifyKnoloReceiptBundleV1({ ...bundle, policy: bad }, image.bytes),
          /^Error: Receipt bundle policy is invalid: Unsupported V5 policy\.$/,
          JSON.stringify(bad)
        )
    );
    assert.equal(box.calls, 0, JSON.stringify(bad));
  }
  // null keeps the message of main (a TypeError on null, no prototype read).
  assert.throws(
    () => verifyKnoloReceiptBundleV1({ ...bundle, policy: null }, image.bytes),
    /Receipt bundle policy is invalid: /
  );
  // rules of another shape: an invalid rule, without reading the prototype.
  for (const [rules, proto] of [
    ['ab', String.prototype],
    [5, Number.prototype],
    [{}, Object.prototype],
  ]) {
    const box = counter();
    withManyPolluted(
      proto,
      [
        ['effect', getterOf(box)],
        ['action', getterOf(box)],
      ],
      () =>
        assert.throws(
          () =>
            verifyKnoloReceiptBundleV1(
              { ...bundle, policy: { ...policy, rules } },
              image.bytes
            ),
          /Receipt bundle policy is invalid: Invalid V5 policy rule\./
        )
    );
    assert.equal(box.calls, 0, JSON.stringify(rules));
  }
  assert.equal(verifyKnoloReceiptBundleV1(bundle, image.bytes).ok, true);
});

test('r9 B-B1: a result whose plan is an EQL string is rejected by the replay, policy evaluation and bundles', () => {
  const valid = queryKnowledgeImageV5(image, 'FROM chunk');
  const forged = { ...valid, plan: 'FROM chunk' };
  assert.throws(() => verifyKnowledgeQueryResultV5(image, forged), {
    message: PLAN_MESSAGE,
  });
  assert.throws(
    () =>
      evaluateKnowledgeQueryPolicyV5(
        image,
        forged,
        policy,
        'box:reader',
        'query'
      ),
    { message: PLAN_MESSAGE }
  );
  const bundle = bundleOf(false);
  const box = counter();
  withPolluted(String.prototype, 'textQuery', getterOf(box), () =>
    assert.throws(
      () =>
        verifyKnoloReceiptBundleV1(
          {
            ...bundle,
            receipt: {
              ...bundle.receipt,
              query: 'anything',
              queryResult: forged,
            },
          },
          image.bytes
        ),
      /^Error: Receipt bundle query result mismatch: V5 query plan must be/
    )
  );
  assert.equal(box.calls, 0);
  // A plain record plan still replays.
  assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, valid));
});

test('r9 B-m1: hits must be an array of records before a hit is read', () => {
  const valid = queryKnowledgeImageV5(image, planOf());
  const box = counter();
  withManyPolluted(
    Number.prototype,
    [
      ['map', getterOf(box)],
      ['length', getterOf(box)],
    ],
    () =>
      assert.throws(
        () => verifyKnowledgeQueryResultV5(image, { ...valid, hits: 1 }),
        {
          message: 'V5 query result root mismatch.',
        }
      )
  );
  assert.equal(box.calls, 0);
  for (const hits of [[null], [[]], ['x'], 'x', {}])
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, { ...valid, hits }),
      { message: 'V5 query result root mismatch.' },
      JSON.stringify(hits)
    );
});

test('r9 A-m1 / B-M1: a null or primitive query result or plan gets the replay message in v1 and v2 bundles', () => {
  for (const v2 of [false, true]) {
    const bundle = bundleOf(v2);
    const withResult = (queryResult) => ({
      ...bundle,
      receipt: { ...bundle.receipt, queryResult },
    });
    for (const queryResult of [null, 5, 'x', []])
      assert.throws(
        () => verifyKnoloReceiptBundleV1(withResult(queryResult), image.bytes),
        { message: 'Receipt bundle query result mismatch: ' + RESULT_MESSAGE },
        String(v2) + ' ' + JSON.stringify(queryResult)
      );
    for (const plan of [null, 5, []])
      assert.throws(
        () =>
          verifyKnoloReceiptBundleV1(
            withResult({ ...bundle.receipt.queryResult, plan }),
            image.bytes
          ),
        { message: 'Receipt bundle query result mismatch: ' + PLAN_MESSAGE },
        String(v2) + ' plan ' + JSON.stringify(plan)
      );
    // A replayable plan of the other version is still rejected by the
    // version check, after the replay.
    const other = bundleOf(!v2);
    assert.throws(
      () =>
        verifyKnoloReceiptBundleV1(
          withResult(other.receipt.queryResult),
          image.bytes
        ),
      /Query receipt version does not match the text query matcher\./
    );
  }
});

test('r9 A-M1: the snapshot calls the outer Proxy traps at most once per key; nested Proxies are copied correctly', () => {
  const outerCalls = new Map();
  const counting =
    (name) =>
    (...args) => {
      const key =
        name === 'getOwnPropertyDescriptor'
          ? name + ':' + String(args[1])
          : name;
      outerCalls.set(key, (outerCalls.get(key) ?? 0) + 1);
      return Reflect[name](...args);
    };
  let innerCalls = 0;
  const inner = new Proxy(
    { a: 1 },
    {
      getOwnPropertyDescriptor(target, key) {
        innerCalls++;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }
  );
  const outer = new Proxy(
    { b: 2 },
    {
      getPrototypeOf: counting('getPrototypeOf'),
      ownKeys: counting('ownKeys'),
      getOwnPropertyDescriptor: counting('getOwnPropertyDescriptor'),
    }
  );
  const nested = new Proxy(inner, {});
  const copy = snapshotRecordOnceV1({ outer, inner, nested }, MALFORMED);
  assert.equal(copy.outer.b, 2);
  assert.equal(copy.inner.a, 1);
  assert.equal(copy.nested.a, 1);
  for (const [key, count] of outerCalls) assert.equal(count, 1, key);
  // The engine runs the inner trap for the inner object and again through
  // the nested Proxy: the body bounds the snapshot's calls, not this count.
  assert.ok(innerCalls >= 2);
});

test('r9 A-M2: looking a trap up on a handler is an engine read (documented); the copy is unchanged', () => {
  const box = counter();
  let copy;
  withPolluted(Object.prototype, 'getPrototypeOf', getterOf(box), () => {
    copy = snapshotRecordOnceV1({ proxy: new Proxy({ a: 1 }, {}) }, MALFORMED);
  });
  assert.equal(copy.proxy.a, 1);
  assert.equal(Object.getPrototypeOf(copy.proxy), null);
  // The getter ran during the engine's trap lookup, not in snapshot code.
  assert.ok(box.calls >= 1);
});

test('r9 A-M3: textQueryViolationV1 acquires each own property once', () => {
  const counts = new Map();
  const tracked = (target, label) =>
    new Proxy(target, {
      getOwnPropertyDescriptor(t, key) {
        const name = label + '.' + String(key);
        counts.set(name, (counts.get(name) ?? 0) + 1);
        return Reflect.getOwnPropertyDescriptor(t, key);
      },
    });
  for (const withMatcher of [true, false]) {
    counts.clear();
    const term = tracked({ text: 'cafe', phrase: false }, 'term');
    const terms = tracked([term], 'terms');
    const input = tracked(
      {
        mode: 'all',
        rank: 'id',
        ...(withMatcher ? { matcher: V2 } : {}),
        terms,
      },
      'tq'
    );
    assert.equal(textQueryViolationV1(input), undefined);
    for (const key of [
      'tq.mode',
      'tq.rank',
      'tq.terms',
      'tq.matcher',
      'terms.length',
      'terms.0',
      'term.text',
      'term.phrase',
    ])
      assert.equal(counts.get(key), 1, withMatcher + ' ' + key);
  }
});

test('r9 A-M4: history decoding and verification write no element through an inherited setter', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const history = historyOf(result);
  const bytes = serializeKnowledgeQueryHistoryV1(history);
  // The setter behaves like an ordinary write (it defines the element), so
  // the generic CBOR decoder, which is out of scope, still works; it counts
  // only the writes of history terms and entries.
  let calls = 0;
  let decoded;
  withPolluted(
    Array.prototype,
    '0',
    {
      set(value) {
        // Writes made by the history code itself, not by the generic CBOR
        // decoder (out of scope).
        const caller = (new Error().stack ?? '').split('\n')[2] ?? '';
        if (/at (asTextQuery|snapshotHistory) /.test(caller)) calls++;
        Object.defineProperty(this, '0', {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      },
    },
    () => {
      decoded = deserializeKnowledgeQueryHistoryV1(bytes);
      verifyKnowledgeQueryHistoryV5(history);
    }
  );
  assert.equal(calls, 0);
  assert.equal(Object.hasOwn(decoded.entries, '0'), true);
  assert.equal(
    Object.hasOwn(decoded.entries[0].plan.textQuery.terms, '0'),
    true
  );
  // Gemini m3: a replaced Array.prototype.push cannot empty the entries.
  const empty = createKnowledgeQueryHistoryV5();
  const savedPush = Array.prototype.push;
  Array.prototype.push = () => 0;
  try {
    assert.throws(
      () =>
        verifyKnowledgeQueryHistoryV5({
          ...history,
          historyRoot: empty.historyRoot,
        }),
      /V5 query history (plan )?root mismatch\./
    );
  } finally {
    Array.prototype.push = savedPush;
  }
});

test('r9 A-M5: the receipt query text is folded once, not once per term', () => {
  const terms = Array.from({ length: 50 }, () => ({
    text: 'cafe',
    phrase: false,
  }));
  const query = 'Le CAFE ouvre';
  const bundle = legacyBundleOf(legacyPlan(terms), query);
  const saved = String.prototype.toLowerCase;
  let calls = 0;
  String.prototype.toLowerCase = function () {
    if (String(this) === query) calls++;
    return saved.call(this);
  };
  try {
    assert.equal(verifyKnoloReceiptBundleV1(bundle, image.bytes).ok, true);
  } finally {
    String.prototype.toLowerCase = saved;
  }
  // The recorded query and its unescaped form (here the same text).
  assert.equal(calls, 2);
  // A term that is not in the query is still rejected.
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        legacyBundleOf(
          legacyPlan([...terms, { text: 'ouvre', phrase: false }]),
          'cafe'
        ),
        image.bytes
      ),
    /query text does not match its plan/
  );
});

test('r9 A-M6: an object shared by plan and another field gets the message of the first path (documented)', () => {
  const shared = {};
  Object.defineProperty(shared, 'invalid', {
    enumerable: true,
    get() {
      throw new Error('must not run');
    },
  });
  const options = { role: 'result', planMalformed: 'PLAN' };
  assert.throws(
    () =>
      snapshotRecordOnceV1({ extra: shared, plan: shared }, 'RESULT', options),
    { message: 'RESULT' }
  );
  assert.throws(
    () =>
      snapshotRecordOnceV1({ plan: shared, extra: shared }, 'RESULT', options),
    { message: 'PLAN' }
  );
});

test('r9 A-m3: appending keeps the other own fields of existing entries, as on main', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const history = historyOf(result);
  history.entries[0].annotation = 'metadata';
  const next = appendKnowledgeQueryHistoryV5(history, result, 2);
  assert.equal(next.entries[0].annotation, 'metadata');
  assert.equal(next.entries.length, 2);
  // Not part of any root: the roots are those of the history without it.
  const plain = appendKnowledgeQueryHistoryV5(historyOf(result), result, 2);
  assert.equal(next.historyRoot, plain.historyRoot);
});

test('r9 A-m4 / A-m5: every field of an envelope counts toward the snapshot depth, encoded or not', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  // result (1) + extra chain: 1 + 1023 objects pass, 1 + 1024 are rejected.
  assert.doesNotThrow(() =>
    verifyKnowledgeQueryResultV5(image, { ...result, extra: nest(1023) })
  );
  assert.throws(
    () => verifyKnowledgeQueryResultV5(image, { ...result, extra: nest(1024) }),
    { message: RESULT_MESSAGE }
  );
});

test('r9 B-m2: hasArrayTerm is gone and an array term is rejected by query and history alike', () => {
  const source = readFileSync(
    new URL('../src/knowledge_query_history_v5.ts', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('hasArrayTerm'), false);
  const arrayTerm = Object.assign([], { text: 'cafe', phrase: false });
  const plan = planOf({
    textQuery: { mode: 'any', rank: 'id', terms: [arrayTerm] },
  });
  assert.throws(() => queryKnowledgeImageV5(image, plan));
  assert.throws(() => historyOf(resultFor(plan)));
});

test('r9 sweep: the query checks the shape of every plan field it reads, without reading a prototype', () => {
  const cases = [
    ['search', 5, Number.prototype, ['split']],
    ['search', true, Boolean.prototype, ['split']],
    ['filters', 'x', String.prototype, ['field', 'value']],
    ['filters', [[]], Array.prototype, ['field', 'value']],
    [
      'filters',
      [{ field: 5, op: '=', value: 'a' }],
      Number.prototype,
      ['slice'],
    ],
    ['orderBy', 'x', String.prototype, ['field', 'direction']],
    ['orderBy', [], Array.prototype, ['field', 'direction']],
    ['orderBy', { field: 5, direction: 'asc' }, Number.prototype, ['slice']],
    ['joins', 'x', String.prototype, ['leftField', 'rightField', 'kind']],
    [
      'joins',
      [{ kind: null, leftField: 5, rightField: 'name' }],
      Number.prototype,
      ['slice'],
    ],
    ['limit', [], Array.prototype, [Symbol.toPrimitive]],
    ['kind', [], Array.prototype, [Symbol.toPrimitive]],
  ];
  for (const [key, value, proto, names] of cases) {
    const box = counter();
    withManyPolluted(
      proto,
      names.map((name) => [name, getterOf(box)]),
      () =>
        assert.throws(
          () =>
            queryKnowledgeImageV5(image, {
              ...barePlan(),
              [key]: value,
            }),
          { message: 'Malformed V5 query plan.' },
          key + ' ' + JSON.stringify(value)
        )
    );
    assert.equal(box.calls, 0, key + ' ' + JSON.stringify(value));
  }
  // Falsy joins (0, '', false) read nothing from Number/String/Boolean.
  // (String.prototype.length is not configurable; a string has its own.)
  for (const [joins, proto] of [
    [0, Number.prototype],
    [false, Boolean.prototype],
  ]) {
    const box = counter();
    withPolluted(proto, 'length', getterOf(box), () =>
      assert.doesNotThrow(() =>
        queryKnowledgeImageV5(image, {
          ...barePlan(),
          joins,
        })
      )
    );
    assert.equal(box.calls, 0, JSON.stringify(joins));
  }
  // Canonical plans are unaffected.
  assert.doesNotThrow(() =>
    queryKnowledgeImageV5(image, {
      ...barePlan(),
      filters: [{ field: 'name', op: '=', value: 'a' }],
      orderBy: { field: 'name', direction: 'desc' },
      joins: [{ kind: null, leftField: 'name', rightField: 'name' }],
    })
  );
});

test('r9 sweep: the EQL parser reads no inherited index and runs no inherited setter', () => {
  const expression = 'FROM chunk WHERE meta.name = "a" LIMIT 5 ';
  const expected = parseKnowledgeQueryV5(expression);
  let calls = 0;
  const counting = {
    get() {
      calls++;
      return undefined;
    },
    set() {
      calls++;
    },
  };
  let parsed;
  withManyPolluted(
    Array.prototype,
    ['0', '1', '6', '7'].map((key) => [key, counting]),
    () =>
      withManyPolluted(
        String.prototype,
        [String(expression.length), String(expression.length + 1)].map(
          (key) => [key, counting]
        ),
        () => {
          parsed = parseKnowledgeQueryV5(expression);
        }
      )
  );
  assert.equal(calls, 0);
  assert.deepEqual(parsed, expected);
});

test('r9 sweep: authorization results are compared without toJSON', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    result,
    policy,
    'box:reader',
    'query'
  );
  const forged = { ...authorization, allowedHits: [], deniedHits: [] };
  withPolluted(
    Array.prototype,
    'toJSON',
    { value: () => [], writable: true },
    () => {
      assert.throws(
        () =>
          verifyKnowledgeAuthorizationResultV5(image, result, policy, forged),
        /V5 authorization result root mismatch\./
      );
      const bundle = bundleOf(false);
      assert.throws(
        () =>
          verifyKnoloReceiptBundleV1(
            {
              ...bundle,
              receipt: {
                ...bundle.receipt,
                authorization: {
                  ...bundle.receipt.authorization,
                  allowedHits: [],
                  deniedHits: [],
                },
              },
            },
            image.bytes
          ),
        /Receipt bundle authorization mismatch\./
      );
    }
  );
  assert.doesNotThrow(() =>
    verifyKnowledgeAuthorizationResultV5(image, result, policy, authorization)
  );
});

test('r9 sweep: hit normalization and policy lists run no inherited setter', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  assert.ok(result.hits.length > 0);
  // A forged kind must not be dropped by a setter on Object.prototype.
  const forged = {
    ...result,
    hits: result.hits.map((hit) => ({ ...hit, kind: 'forged' })),
  };
  // Setters that behave like ordinary writes and count the writes under
  // test: the image code (out of scope) keeps working.
  const ordinary = (key, count) => ({
    set(value) {
      if (count(value)) calls++;
      Object.defineProperty(this, key, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    },
  });
  let calls = 0;
  withPolluted(
    Object.prototype,
    'kind',
    ordinary('kind', (value) => value === 'forged'),
    () =>
      assert.throws(() => verifyKnowledgeQueryResultV5(image, forged), {
        message: 'V5 query result root mismatch.',
      })
  );
  assert.equal(calls, 0);
  calls = 0;
  let authorization;
  withPolluted(
    Array.prototype,
    '0',
    ordinary('0', (value) => Boolean(value && value.objectId)),
    () => {
      authorization = evaluateKnowledgeQueryPolicyV5(
        image,
        result,
        policy,
        'box:reader',
        'query'
      );
    }
  );
  assert.equal(calls, 0);
  assert.equal(authorization.allowedHits.length, result.hits.length);
});

test('r9 sweep: jsonTextV1 gives the JSON.stringify text for JSON data', () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const make = (depth) => {
    const pick = random();
    if (depth > 3 || pick < 0.3)
      return [null, true, false, 0, -1.5, 'a"\\\n\u2028', undefined, NaN][
        Math.floor(random() * 8)
      ];
    if (pick < 0.6)
      return Array.from({ length: Math.floor(random() * 4) }, () =>
        make(depth + 1)
      );
    const record = {};
    for (const key of ['b', 'a', '10', '2', 'é', 'Z'])
      if (random() < 0.5) record[key] = make(depth + 1);
    return record;
  };
  const sorted = (value) => {
    if (Array.isArray(value)) return value.map(sorted);
    if (value && typeof value === 'object') {
      const out = {};
      for (const key of Object.keys(value).sort())
        if (value[key] !== undefined) out[key] = sorted(value[key]);
      return out;
    }
    return value;
  };
  for (let index = 0; index < 500; index++) {
    const value = make(0);
    assert.equal(jsonTextV1(value), JSON.stringify(value));
    assert.equal(jsonTextV1(value, true), JSON.stringify(sorted(value)));
    const nullProto = snapshotRecordOnceV1(
      { value: value === undefined ? null : value },
      MALFORMED
    );
    assert.equal(jsonTextV1(nullProto), JSON.stringify(nullProto));
  }
});

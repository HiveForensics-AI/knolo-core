import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';

const V2 = 'unicode-nfkc-v2';
const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('A cafe. cafeteria'),
      meta: { name: 'a', path: 'a.md' },
    },
  ],
});
const planOf = (matcher, extra = {}) => ({
  version: matcher === V2 ? 2 : 1,
  source: 'knowledge-image-v5',
  kind: 'chunk',
  filters: [],
  search: null,
  limit: 10,
  textQuery: {
    mode: 'any',
    rank: 'id',
    ...(matcher === null ? {} : { matcher }),
    terms: [{ text: 'cafe', phrase: false }],
  },
  ...extra,
});
const MATCHERS = [null, 'legacy-v1', V2];
const rejects = (fn, label) => assert.throws(fn, Error, label);
const historyOf = (result) =>
  appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), result, 1);

test('r5 B1: own methods and other own keys of arrays are rejected, and never run', () => {
  for (const matcher of MATCHERS) {
    for (const method of ['some', 'map', 'every', 'forEach', 'filter']) {
      for (const where of ['filters', 'terms']) {
        let calls = 0;
        const p = planOf(matcher);
        const array = where === 'filters' ? p.filters : p.textQuery.terms;
        Object.defineProperty(array, method, {
          value: () => {
            calls += 1;
            return [];
          },
          enumerable: false,
        });
        rejects(
          () => queryKnowledgeImageV5(image, p),
          matcher + ' ' + where + ' ' + method
        );
        const honest = queryKnowledgeImageV5(image, planOf(matcher));
        rejects(
          () => historyOf({ ...honest, plan: p }),
          matcher + ' history ' + where + ' ' + method
        );
        assert.equal(calls, 0, 'own method ran');
      }
    }
    // A method that changes the array while it runs.
    const p = planOf(matcher, {
      joins: [{ kind: null, leftField: 42, rightField: 'id' }],
    });
    Object.defineProperty(p.joins, 'some', { value: () => false });
    rejects(() => queryKnowledgeImageV5(image, p), 'joins.some');
    rejects(() =>
      historyOf({ ...queryKnowledgeImageV5(image, planOf(matcher)), plan: p })
    );
  }
});

test('r5 B1: a non-array filters or joins, holes and foreign prototypes are rejected', () => {
  for (const matcher of MATCHERS) {
    const objectJoins = planOf(matcher, {
      joins: {
        get x() {
          return 1;
        },
      },
    });
    rejects(() => queryKnowledgeImageV5(image, objectJoins), 'object joins');
    const objectFilters = planOf(matcher, {
      filters: { [Symbol.iterator]() {}, length: 0 },
    });
    rejects(
      () => queryKnowledgeImageV5(image, objectFilters),
      'object filters'
    );
    const sparse = planOf(matcher);
    sparse.filters = [{ field: 'meta.name', op: '=', value: 'a' }];
    sparse.filters.length = 3;
    rejects(() => queryKnowledgeImageV5(image, sparse), 'sparse filters');
    const hole = planOf(matcher);
    hole.textQuery.terms = new Array(1);
    rejects(() => queryKnowledgeImageV5(image, hole), 'hole');
    const foreign = planOf(matcher);
    Object.setPrototypeOf(foreign.filters, Object.create(Array.prototype));
    rejects(() => queryKnowledgeImageV5(image, foreign), 'foreign prototype');
    class List extends Array {}
    const subclass = planOf(matcher);
    subclass.filters = List.from([]);
    rejects(() => queryKnowledgeImageV5(image, subclass), 'array subclass');
  }
});

test('r5 B1/M1: unknown keys are snapshotted recursively, at every depth', () => {
  for (const matcher of MATCHERS) {
    // A getter under an unknown key never runs.
    let calls = 0;
    const nested = {};
    Object.defineProperty(nested, 'x', {
      enumerable: true,
      get() {
        calls += 1;
        return 1;
      },
    });
    for (const place of ['plan', 'orderBy', 'filter', 'join']) {
      const p = planOf(matcher, {
        orderBy: { field: 'id', direction: 'asc' },
        filters: [{ field: 'meta.name', op: '=', value: 'a' }],
        joins: [{ kind: null, leftField: 'id', rightField: 'id' }],
      });
      const holder =
        place === 'plan'
          ? p
          : place === 'orderBy'
            ? p.orderBy
            : place === 'filter'
              ? p.filters[0]
              : p.joins[0];
      holder.extra = nested;
      rejects(() => queryKnowledgeImageV5(image, p), place);
      assert.equal(calls, 0, 'getter ran under ' + place);
    }
    // Objects in scalar fields.
    for (const key of ['kind', 'limit', 'search']) {
      const p = planOf(matcher);
      p[key] = {
        get boom() {
          return 1;
        },
      };
      rejects(() => queryKnowledgeImageV5(image, p), 'object in ' + key);
    }
    const fv = planOf(matcher, {
      filters: [
        {
          field: 'meta.name',
          op: '=',
          value: {
            get a() {
              calls += 1;
              return 1;
            },
          },
        },
      ],
    });
    rejects(() => queryKnowledgeImageV5(image, fv), 'accessor in filter value');
    assert.equal(calls, 0, 'getter ran in filter value');
    // The result shares no object with the caller.
    const metadata = { tag: 'original', list: [{ deep: 1 }] };
    const input = planOf(matcher, { metadata });
    const result = queryKnowledgeImageV5(image, input);
    assert.notEqual(result.plan.metadata, metadata);
    assert.notEqual(result.plan.metadata.list, metadata.list);
    metadata.tag = 'modified';
    metadata.list[0].deep = 2;
    assert.equal(result.plan.metadata.tag, 'original');
    assert.equal(result.plan.metadata.list[0].deep, 1);
    assert.equal(
      result.planRoot,
      digestDomain('query-plan', canonicalCbor(result.plan))
    );
    verifyKnowledgeQueryResultV5(image, result);
  }
});

test('r5 M1: Date, Map, class instances, typed arrays and functions are rejected, never coerced', () => {
  class Custom {}
  for (const matcher of MATCHERS) {
    for (const odd of [
      new Date(0),
      new Map(),
      new Custom(),
      new Uint8Array([1]),
    ]) {
      const tq = planOf(matcher);
      tq.textQuery = Object.assign(odd, tq.textQuery);
      rejects(() => queryKnowledgeImageV5(image, tq), 'non-plain textQuery');
      const term = planOf(matcher);
      term.textQuery.terms = [
        Object.assign(odd, { text: 'cafe', phrase: false }),
      ];
      rejects(() => queryKnowledgeImageV5(image, term), 'non-plain term');
    }
    const fn = planOf(matcher, { extra: () => 1 });
    rejects(() => queryKnowledgeImageV5(image, fn), 'function value');
    // Null-prototype records stay accepted.
    const bare = planOf(matcher);
    bare.textQuery.terms = [
      Object.assign(Object.create(null), { text: 'cafe', phrase: false }),
    ];
    assert.equal(queryKnowledgeImageV5(image, bare).hits.length >= 1, true);
  }
});

test('r5 M2: symbol keys are rejected on records and arrays, accessors included, without running', () => {
  for (const matcher of MATCHERS) {
    let calls = 0;
    const onArray = planOf(matcher);
    Object.defineProperty(onArray.textQuery.terms, Symbol.iterator, {
      get() {
        calls += 1;
        return function* () {};
      },
    });
    rejects(
      () => queryKnowledgeImageV5(image, onArray),
      'symbol accessor on terms'
    );
    const dataSymbol = planOf(matcher);
    dataSymbol.filters[Symbol.for('x')] = 1;
    rejects(
      () => queryKnowledgeImageV5(image, dataSymbol),
      'symbol data on filters'
    );
    const onRecord = planOf(matcher);
    onRecord.textQuery[Symbol('s')] = 1;
    rejects(
      () => queryKnowledgeImageV5(image, onRecord),
      'symbol on textQuery'
    );
    const onPlan = planOf(matcher);
    onPlan[Symbol('s')] = 1;
    rejects(() => queryKnowledgeImageV5(image, onPlan), 'symbol on plan');
    assert.equal(calls, 0);
  }
});

test('r5 M4: inherited and hidden fields are never read; hidden known fields are rejected, inherited ones are absent', () => {
  // A record whose prototype is not Object.prototype or null is rejected,
  // even if the inherited field is optional.
  const textQuery = Object.assign(Object.create({ matcher: V2 }), {
    mode: 'any',
    rank: 'id',
    terms: [{ text: 'cafe', phrase: false }],
  });
  const p = planOf(null);
  p.textQuery = textQuery;
  rejects(() => queryKnowledgeImageV5(image, p), 'custom prototype textQuery');
  // An optional field inherited from Object.prototype (prototype pollution)
  // is never read: the copy has a null prototype and only own keys.
  Object.defineProperty(Object.prototype, 'matcher', {
    value: V2,
    configurable: true,
    enumerable: false,
  });
  try {
    const polluted = queryKnowledgeImageV5(image, planOf(null));
    assert.equal(polluted.plan.version, 1);
    assert.equal(Object.hasOwn(polluted.plan.textQuery, 'matcher'), false);
  } finally {
    delete Object.prototype.matcher;
  }
  // Inherited known field of the plan: absent, so the plan is malformed.
  const inherited = Object.assign(Object.create({ limit: 10 }), planOf(null));
  delete inherited.limit;
  rejects(() => queryKnowledgeImageV5(image, inherited), 'inherited limit');
  // Hidden known field: rejected.
  const hidden = planOf(null);
  Object.defineProperty(hidden, 'limit', { enumerable: false });
  rejects(() => queryKnowledgeImageV5(image, hidden), 'hidden limit');
  // Hidden unknown key: rejected too, since a direct read could still see it.
  const hiddenExtra = planOf(null, {});
  Object.defineProperty(hiddenExtra, 'extra', { value: 1, enumerable: false });
  rejects(() => queryKnowledgeImageV5(image, hiddenExtra), 'hidden extra');
  const withMatcher = planOf(V2);
  Object.defineProperty(withMatcher.textQuery, 'extra', {
    value: 1,
    enumerable: false,
  });
  rejects(
    () => queryKnowledgeImageV5(image, withMatcher),
    'hidden extra with matcher'
  );
  // Copies have a null prototype: a polluted Object.prototype is not seen.
  const copy = queryKnowledgeImageV5(image, planOf(null)).plan;
  assert.equal(Object.getPrototypeOf(copy), null);
  assert.equal(Object.getPrototypeOf(copy.textQuery), null);
});

test('r5 m4: depth is bounded and cycles are rejected', () => {
  let deep = 1;
  for (let i = 0; i < 40; i++) deep = { deep };
  rejects(
    () => queryKnowledgeImageV5(image, planOf(null, { extra: deep })),
    'deep'
  );
  // r7: the canonical CBOR depth limit is applied where main applies it,
  // when the plan is encoded, with main's message.
  assert.throws(
    () => queryKnowledgeImageV5(image, planOf(null, { extra: deep })),
    /V5 CBOR nesting exceeds the limit\./
  );
  const cyclic = {};
  cyclic.self = cyclic;
  rejects(
    () => queryKnowledgeImageV5(image, planOf(null, { extra: cyclic })),
    'cycle'
  );
  assert.throws(
    () => queryKnowledgeImageV5(image, planOf(null, { extra: cyclic })),
    /accessors are rejected/
  );
  let ok = 1;
  for (let i = 0; i < 10; i++) ok = { ok };
  assert.equal(
    queryKnowledgeImageV5(image, planOf(null, { extra: ok })).hits.length >= 1,
    true
  );
});

test('r5 B2: append reads every field of the result once, and a returned history verifies', () => {
  for (const matcher of MATCHERS) {
    const honest = queryKnowledgeImageV5(image, planOf(matcher));
    const other = digestDomain('query-plan', canonicalCbor({ other: true }));
    for (const key of [
      'planRoot',
      'stateRoot',
      'resultRoot',
      'version',
      'plan',
    ]) {
      let reads = 0;
      const result = { ...honest };
      const good = honest[key];
      Object.defineProperty(result, key, {
        enumerable: true,
        configurable: true,
        get() {
          reads += 1;
          return reads <= 2 ? good : other;
        },
      });
      rejects(() => historyOf(result), 'accessor ' + key);
      assert.equal(reads, 0, 'accessor ran: ' + key);
    }
    const history = historyOf(honest);
    verifyKnowledgeQueryHistoryV5(history);
    verifyKnowledgeQueryHistoryV5(
      deserializeKnowledgeQueryHistoryV1(
        serializeKnowledgeQueryHistoryV1(history)
      )
    );
  }
});

test('r5 B2: replay reads every field of the result once', () => {
  for (const matcher of MATCHERS) {
    const honest = queryKnowledgeImageV5(image, planOf(matcher));
    verifyKnowledgeQueryResultV5(image, honest);
    for (const key of [
      'planRoot',
      'stateRoot',
      'resultRoot',
      'plan',
      'hits',
      'version',
    ]) {
      let reads = 0;
      const result = { ...honest };
      const good = honest[key];
      Object.defineProperty(result, key, {
        enumerable: true,
        configurable: true,
        get() {
          reads += 1;
          return good;
        },
      });
      rejects(
        () => verifyKnowledgeQueryResultV5(image, result),
        'accessor ' + key
      );
      assert.equal(reads, 0, 'accessor ran: ' + key);
    }
  }
});

test('r5 m1: history and entries reject accessors without running them', () => {
  const honest = queryKnowledgeImageV5(image, planOf(null));
  const history = historyOf(honest);
  for (const key of ['version', 'entries', 'historyRoot']) {
    let reads = 0;
    const copy = { ...history };
    Object.defineProperty(copy, key, {
      enumerable: true,
      get() {
        reads += 1;
        return history[key];
      },
    });
    rejects(() => verifyKnowledgeQueryHistoryV5(copy), key);
    assert.equal(reads, 0, key);
  }
  for (const key of ['plan', 'planRoot', 'at', 'entryRoot']) {
    let reads = 0;
    const entry = { ...history.entries[0] };
    Object.defineProperty(entry, key, {
      enumerable: true,
      get() {
        reads += 1;
        return history.entries[0][key];
      },
    });
    rejects(
      () => verifyKnowledgeQueryHistoryV5({ ...history, entries: [entry] }),
      key
    );
    assert.equal(reads, 0, key);
  }
});

// ---- receipts -------------------------------------------------------------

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
const receiptImage = createKnowledgeImageV5({
  actor: 'receipt-r5',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Le cafe ouvre. cafeteria'),
      meta: { path: 'menu.md' },
    },
  ],
});
function bundle(terms, queryText, mode = 'all') {
  const queryResult = queryKnowledgeImageV5(receiptImage, {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: { mode, terms, rank: 'relevance', matcher: V2 },
  });
  const authorization = evaluateKnowledgeQueryPolicyV5(
    receiptImage,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const byteSha256 = createHash('sha256')
    .update(receiptImage.bytes)
    .digest('hex');
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v2',
    pack: { byteSha256, stateRoot: receiptImage.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v2',
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-12T00:00:00.000Z',
      imageId: 'menu',
      byteSha256,
      stateRoot: receiptImage.stateRoot,
      query: queryText,
      match: authorization.allowedHits.length ? 'all' : 'none',
      hitCount: authorization.allowedHits.length,
      queryResult,
      authorization,
      returned: [],
    },
  };
}
const verifies = (terms, queryText, mode = 'all') => {
  try {
    verifyKnoloReceiptBundleV1(
      bundle(terms, queryText, mode),
      receiptImage.bytes
    );
    return true;
  } catch {
    return false;
  }
};
const term = (text, phrase = false) => ({ text, phrase });

test('r5 M3: the receipt query-text check is a necessary consistency check, not a proof of derivation', () => {
  // Guaranteed: every plan term appears, folded, as a substring of the folded
  // recorded query (or, for a non-idempotent fold, as a substring of the
  // recorded query itself).
  assert.equal(verifies([term('cafe')], 'cafe'), true);
  assert.equal(verifies([term('cafe')], 'refund policy'), false);
  // Not guaranteed: the term is a whole word of the query.
  assert.equal(verifies([term('cafe')], 'cafeteria'), true);
  assert.equal(verifies([term('afe')], 'cafe'), true);
  // Not guaranteed: mode, phrase flags and the set of terms match the query.
  // The query-text check does not look at the mode: with mode 'any' the
  // bundle is refused by the separate match check, not by the query text.
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        bundle([term('cafe')], 'cafe menu', 'any'),
        receiptImage.bytes
      ),
    /match does not agree/
  );
  assert.equal(verifies([term('cafe', true)], 'cafe'), true);
  assert.equal(verifies([term('cafe')], 'cafe menu'), true);
});

test('r5 m2: a whitespace-only term never matches a recorded query', () => {
  for (const blank of [' ', '\u0085', '\u00a0', '  ']) {
    assert.equal(
      verifies([term(blank)], 'cafe menu'),
      false,
      JSON.stringify(blank)
    );
  }
});

test('r5 M1: an array plan or an array result is rejected by the snapshot with its own message', () => {
  const message =
    /must be a plain object whose own keys are enumerable data properties/;
  for (const bad of [[], Object.assign([], planOf(null)), new Date()]) {
    assert.throws(() => queryKnowledgeImageV5(image, bad), message);
  }
  assert.throws(
    () => verifyKnowledgeQueryResultV5(image, []),
    /V5 query result must be a plain object/
  );
});

test('r5 m1 (Gemini), r7: a falsy joins value is ignored by the history, as by the query and on main', () => {
  for (const joins of ['', 0, false]) {
    const result = queryKnowledgeImageV5(image, planOf(null, { joins }));
    assert.doesNotThrow(() => historyOf(result), JSON.stringify(joins));
  }
  const ok = queryKnowledgeImageV5(image, planOf(null, { joins: null }));
  assert.doesNotThrow(() => historyOf(ok));
});

test('r5 B2: policy evaluation authorizes the hits it verified, not a later read', () => {
  const policyImage = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('A cafe. cafeteria'),
        meta: { name: 'a', path: 'a.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('secret cafe'),
        meta: { name: 'b', path: 'b.md' },
      },
    ],
  });
  const result = queryKnowledgeImageV5(policyImage, planOf(null));
  const base = evaluateKnowledgeQueryPolicyV5(
    policyImage,
    result,
    policy,
    'box:reader'
  );
  assert.equal(base.allowedHits.length, result.hits.length);
  assert.equal(result.hits.length > 0, true);
  let reads = 0;
  const trapped = new Proxy(
    { ...result },
    {
      get(target, key, receiver) {
        if (key === 'hits') {
          reads++;
          return [];
        }
        return Reflect.get(target, key, receiver);
      },
    }
  );
  const evaluated = evaluateKnowledgeQueryPolicyV5(
    policyImage,
    trapped,
    policy,
    'box:reader'
  );
  assert.equal(evaluated.allowedHits.length, base.allowedHits.length);
  assert.equal(evaluated.authorizationRoot, base.authorizationRoot);
  assert.equal(reads, 0);
});

test('r5 B2: the receipt query-text check sees the plan that was replayed', () => {
  const good = bundle([term('cafe')], 'cafe');
  assert.doesNotThrow(() =>
    verifyKnoloReceiptBundleV1(good, receiptImage.bytes)
  );
  let reads = 0;
  const real = good.receipt.queryResult;
  const trapped = new Proxy(
    { ...real },
    {
      get(target, key, receiver) {
        if (key === 'plan') {
          reads++;
          return {
            ...real.plan,
            textQuery: {
              ...real.plan.textQuery,
              terms: [{ text: 'tea', phrase: false }],
            },
          };
        }
        return Reflect.get(target, key, receiver);
      },
    }
  );
  const forged = bundle([term('cafe')], 'tea');
  forged.receipt.queryResult = trapped;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(forged, receiptImage.bytes),
    /query text does not match its plan/
  );
  assert.equal(reads, 0);
});

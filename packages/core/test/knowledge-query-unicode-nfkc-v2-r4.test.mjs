import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  foldUnicodeNfkcCasefoldV2,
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
      bytes: encoder.encode('A cafe.'),
      meta: { name: 'a', path: 'a.md' },
    },
  ],
});
const planOf = (matcher, textQueryExtra = {}) => ({
  version: matcher === V2 ? 2 : 1,
  source: 'knowledge-image-v5',
  kind: 'chunk',
  filters: [],
  search: null,
  limit: 10,
  textQuery: {
    mode: 'any',
    rank: 'id',
    matcher,
    terms: [{ text: 'cafe', phrase: false }],
    ...textQueryExtra,
  },
});
// A data property becomes an own enumerable accessor returning the same
// value, and counts its calls.
function accessor(object, key, counter) {
  const value = object[key];
  Object.defineProperty(object, key, {
    enumerable: true,
    configurable: true,
    get() {
      counter.calls += 1;
      return value;
    },
  });
}
const PLAN_KEYS = [
  'version',
  'source',
  'kind',
  'filters',
  'search',
  'limit',
  'textQuery',
];
const TEXT_QUERY_KEYS = ['mode', 'rank', 'matcher', 'terms'];

test('r4 structure: every plan, textQuery and term field rejects an accessor before it runs, in every entry point', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const places = [
      ...PLAN_KEYS.map((key) => [key, (p) => p]),
      ...TEXT_QUERY_KEYS.map((key) => ['textQuery.' + key, (p) => p.textQuery]),
      ['term.text', (p) => p.textQuery.terms[0]],
      ['term.phrase', (p) => p.textQuery.terms[0]],
    ];
    for (const [label, holder] of places) {
      const key = label.split('.').pop();
      const make = () => {
        const counter = { calls: 0 };
        const p = planOf(matcher);
        accessor(holder(p), key, counter);
        return { p, counter };
      };
      // The query entry point.
      let { p, counter } = make();
      assert.throws(
        () => queryKnowledgeImageV5(image, p),
        Error,
        matcher + ' query ' + label
      );
      assert.equal(counter.calls, 0, matcher + ' query getter ran: ' + label);
      // Replay of a recorded result.
      const honest = queryKnowledgeImageV5(image, planOf(matcher));
      ({ p, counter } = make());
      assert.throws(
        () => verifyKnowledgeQueryResultV5(image, { ...honest, plan: p }),
        Error,
        matcher + ' replay ' + label
      );
      assert.equal(counter.calls, 0, matcher + ' replay getter ran: ' + label);
      // History append and verify.
      ({ p, counter } = make());
      assert.throws(
        () =>
          appendKnowledgeQueryHistoryV5(
            createKnowledgeQueryHistoryV5(),
            { ...honest, plan: p },
            1
          ),
        Error,
        matcher + ' history ' + label
      );
      assert.equal(counter.calls, 0, matcher + ' history getter ran: ' + label);
    }
  }
});

test('r4 structure: an inherited field is never read; the plan must be a plain object', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const full = planOf(matcher);
    // Every field inherited from a prototype.
    assert.throws(
      () => queryKnowledgeImageV5(image, Object.create(full)),
      Error,
      matcher + ' prototype plan'
    );
    // One inherited field: own textQuery missing, inherited through a getter.
    const proto = {};
    Object.defineProperty(proto, 'textQuery', {
      enumerable: true,
      get: () => full.textQuery,
    });
    const own = { ...full };
    delete own.textQuery;
    assert.throws(
      () => queryKnowledgeImageV5(image, Object.setPrototypeOf(own, proto)),
      Error,
      matcher + ' inherited textQuery'
    );
    // A class instance is not a plain object.
    class Plan {}
    assert.throws(
      () => queryKnowledgeImageV5(image, Object.assign(new Plan(), full)),
      Error,
      matcher + ' class instance'
    );
    // Same for a recorded result and for history.
    const honest = queryKnowledgeImageV5(image, full);
    assert.throws(
      () =>
        verifyKnowledgeQueryResultV5(image, {
          ...honest,
          plan: Object.create(full),
        }),
      Error
    );
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          createKnowledgeQueryHistoryV5(),
          { ...honest, plan: Object.create(full) },
          1
        ),
      Error
    );
  }
});

test('r4 structure: the result holds a plain copy and later changes to the caller plan cannot change it', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const input = planOf(matcher);
    const result = queryKnowledgeImageV5(image, input);
    const before = digestDomain('query-plan', canonicalCbor(result.plan));
    assert.equal(before, result.planRoot, matcher);
    assert.notEqual(result.plan, input);
    assert.notEqual(result.plan.textQuery, input.textQuery);
    input.limit = 1;
    input.textQuery.terms[0].text = 'other';
    assert.equal(
      digestDomain('query-plan', canonicalCbor(result.plan)),
      before
    );
    verifyKnowledgeQueryResultV5(image, result);
    // Round trip through history keeps the same plan root.
    const history = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      result,
      1
    );
    verifyKnowledgeQueryHistoryV5(history);
    const again = deserializeKnowledgeQueryHistoryV1(
      serializeKnowledgeQueryHistoryV1(history)
    );
    verifyKnowledgeQueryHistoryV5(again);
  }
});

test('r4 M2: a legacy plan keeps its exact roots; only non-canonical inputs are newly rejected', () => {
  // Canonical legacy plan: plain data, enumerable, own.
  const plan = planOf('legacy-v1');
  delete plan.textQuery.matcher;
  const result = queryKnowledgeImageV5(image, plan);
  assert.equal(
    result.planRoot,
    digestDomain('query-plan', canonicalCbor(plan))
  );
  assert.equal(result.hits.length, 1);
  // Newly rejected: an own accessor, a hidden known field, an inherited known
  // field, a class instance (see the PR body, section "Legacy plans").
  const counter = { calls: 0 };
  const withAccessor = planOf('legacy-v1');
  delete withAccessor.textQuery.matcher;
  accessor(withAccessor, 'limit', counter);
  assert.throws(() => queryKnowledgeImageV5(image, withAccessor));
  assert.equal(counter.calls, 0);
  const hidden = planOf('legacy-v1');
  delete hidden.textQuery.matcher;
  Object.defineProperty(hidden, 'limit', { enumerable: false });
  assert.throws(() => queryKnowledgeImageV5(image, hidden));
});

test('r4 m1: version 2 without a textQuery names the missing textQuery', () => {
  const p = planOf(V2);
  delete p.textQuery;
  assert.throws(
    () => queryKnowledgeImageV5(image, p),
    /requires a textQuery with matcher 'unicode-nfkc-v2'; a plan without textQuery uses version 1/
  );
  const w = planOf('legacy-v1');
  w.version = 2;
  assert.throws(
    () => queryKnowledgeImageV5(image, w),
    /requires textQuery\.matcher 'unicode-nfkc-v2'/
  );
});

// ---- receipt query-text check -------------------------------------------

const here = path.dirname(fileURLToPath(import.meta.url));
void here;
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
  actor: 'receipt-r4',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Le cafe ouvre. x'),
      meta: { path: 'menu.md' },
    },
  ],
});
// A redacted query bundle (no record digest) for the given terms and recorded
// query text: only the query-text check relates the text to the plan.
function forged(terms, queryText) {
  const queryResult = queryKnowledgeImageV5(receiptImage, {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: { mode: 'all', terms, rank: 'relevance', matcher: V2 },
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
const verifies = (terms, queryText) => {
  try {
    verifyKnoloReceiptBundleV1(forged(terms, queryText), receiptImage.bytes);
    return true;
  } catch {
    return false;
  }
};
const term = (text) => ({ text, phrase: false });

test('r4 M3: the query-text check rejects forged receipts', () => {
  // Honest controls.
  assert.equal(verifies([term('cafe')], 'cafe'), true);
  assert.equal(verifies([term('cafe')], 'Le CAFE'), true);
  // An unrelated term.
  assert.equal(verifies([term('cafe')], 'refund policy'), false);
  // A term that folds to nothing matches no hits and no query text; before,
  // it was vacuously present in every query text.
  for (const empty of ['\u00ad', '\u200b', '\u034f']) {
    assert.equal(foldUnicodeNfkcCasefoldV2(empty), '');
    assert.equal(
      verifies([term(empty)], 'refund policy'),
      false,
      JSON.stringify(empty)
    );
    assert.equal(verifies([term(empty)], empty), false, JSON.stringify(empty));
    assert.equal(verifies([term('cafe'), term(empty)], 'cafe'), false);
  }
  // A modified term list.
  assert.equal(verifies([term('cafe'), term('refund')], 'cafe'), false);
});

test('r4 M3: a Stream-Safe word still verifies when the recorded query holds its folded form', () => {
  const x = 'a' + '\u0316'.repeat(29) + '\u0345\u0301';
  const once = foldUnicodeNfkcCasefoldV2(x);
  assert.notEqual(foldUnicodeNfkcCasefoldV2(once), once);
  assert.equal(verifies([term(x)], x), true);
  assert.equal(verifies([term(x)], once), true);
  assert.equal(verifies([term(x)], 'unrelated'), false);
});

test('r4 structure: filters, orderBy, joins and array elements are snapshotted too', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const extras = () => ({
      filters: [{ field: 'meta.name', op: '=', value: 'a' }],
      orderBy: { field: 'id', direction: 'asc' },
      joins: [{ kind: null, leftField: 'meta.name', rightField: 'meta.name' }],
    });
    // Control: the extras run.
    const control = { ...planOf(matcher), ...extras() };
    assert.equal(queryKnowledgeImageV5(image, control).hits.length, 1, matcher);
    const holders = [
      ['filters[0].field', (p) => p.filters[0], 'field'],
      ['filters[0].op', (p) => p.filters[0], 'op'],
      ['filters[0].value', (p) => p.filters[0], 'value'],
      ['orderBy.field', (p) => p.orderBy, 'field'],
      ['orderBy.direction', (p) => p.orderBy, 'direction'],
      ['joins[0].leftField', (p) => p.joins[0], 'leftField'],
      ['joins[0].rightField', (p) => p.joins[0], 'rightField'],
      ['filters', (p) => p, 'filters'],
      ['orderBy', (p) => p, 'orderBy'],
      ['joins', (p) => p, 'joins'],
      ['filters array index', (p) => p.filters, '0'],
      ['joins array index', (p) => p.joins, '0'],
    ];
    for (const [label, holder, key] of holders) {
      const counter = { calls: 0 };
      const p = { ...planOf(matcher), ...extras() };
      accessor(holder(p), key, counter);
      assert.throws(() => queryKnowledgeImageV5(image, p), Error, label);
      assert.equal(counter.calls, 0, matcher + ' getter ran: ' + label);
    }
  }
});

test('r4 structure: a hidden array element or hidden known key on an array is rejected', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const hiddenIndex = planOf(matcher);
    Object.defineProperty(hiddenIndex.textQuery.terms, '0', {
      enumerable: false,
    });
    assert.throws(
      () => queryKnowledgeImageV5(image, hiddenIndex),
      Error,
      matcher
    );
    const hiddenName = planOf(matcher);
    Object.defineProperty(hiddenName.textQuery.terms, 'mode', {
      value: 'all',
      enumerable: false,
    });
    assert.throws(
      () => queryKnowledgeImageV5(image, hiddenName),
      Error,
      matcher
    );
  }
});

test('r4 structure: a plan with search and textQuery together is rejected', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const p = { ...planOf(matcher), search: 'cafe' };
    assert.throws(
      () => queryKnowledgeImageV5(image, p),
      /cannot set search and textQuery together/,
      matcher
    );
  }
});

test('r4 structure: a named own accessor on an array is rejected before it runs', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const counter = { calls: 0 };
    const p = planOf(matcher);
    Object.defineProperty(p.textQuery.terms, 'extra', {
      enumerable: true,
      configurable: true,
      get() {
        counter.calls += 1;
        return 1;
      },
    });
    assert.throws(() => queryKnowledgeImageV5(image, p), Error, matcher);
    assert.equal(counter.calls, 0, matcher);
    // An array textQuery is snapshotted the same way.
    const counter2 = { calls: 0 };
    const q = planOf(matcher);
    const asArray = Object.assign([], q.textQuery);
    accessor(asArray, 'terms', counter2);
    q.textQuery = asArray;
    assert.throws(() => queryKnowledgeImageV5(image, q), Error, matcher);
    assert.equal(counter2.calls, 0, matcher);
  }
});

test('r4 structure: a plan with a null prototype runs and keeps its plan root', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const plain = queryKnowledgeImageV5(image, planOf(matcher));
    const bare = Object.setPrototypeOf(planOf(matcher), null);
    const result = queryKnowledgeImageV5(image, bare);
    assert.equal(result.planRoot, plain.planRoot, matcher);
    assert.equal(result.hits.length, 1, matcher);
  }
});

test('r4 structure: a history entry plan with an accessor is rejected in append, verify and serialize without running it', () => {
  for (const matcher of ['legacy-v1', V2]) {
    const result = queryKnowledgeImageV5(image, planOf(matcher));
    const honest = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      result,
      1
    );
    for (const key of ['limit', 'source', 'version']) {
      const history = structuredClone(honest);
      const counter = { calls: 0 };
      accessor(history.entries[0].plan, key, counter);
      assert.throws(() => verifyKnowledgeQueryHistoryV5(history), Error, key);
      assert.throws(
        () => serializeKnowledgeQueryHistoryV1(history),
        Error,
        key
      );
      assert.throws(
        () => appendKnowledgeQueryHistoryV5(history, result, 2),
        Error,
        key
      );
      assert.equal(counter.calls, 0, matcher + ' history getter ran: ' + key);
    }
  }
});

test('r4 M3: a term is matched by its fold, not by a raw or half-folded piece of the query', () => {
  // The fold of 'E' is 'e'; the recorded query holds 'e' with an acute accent,
  // whose fold is the single letter U+00E9, so the plan names another word.
  assert.equal(verifies([term('E')], 'e\u0301'), false);
  assert.equal(verifies([term('e')], 'e\u0301'), false);
  assert.equal(verifies([term('\u00e9')], 'e\u0301'), true);
});

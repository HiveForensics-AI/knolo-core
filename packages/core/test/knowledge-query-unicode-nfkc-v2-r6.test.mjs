import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { snapshotPlanV1 } from '../dist/knowledge_query_v5.js';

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
  verifyKnowledgeAuthorizationResultV5,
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
const rejects = (fn, label) => assert.throws(fn, Error, label);
const historyOf = (result) =>
  appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), result, 1);
const clone = (value) => JSON.parse(JSON.stringify(value));
const hide = (object, key) =>
  Object.defineProperty(object, key, { enumerable: false });
const getter = (object, key, get) =>
  Object.defineProperty(object, key, {
    get,
    enumerable: true,
    configurable: true,
  });

// ---- B1: a nested key named 'plan' is snapshotted like any other key --------

test("r6 B1: a nested key named 'plan' is snapshotted at every depth", () => {
  const honest = queryKnowledgeImageV5(image, planOf());
  const nested = () => {
    const p = planOf();
    p.plan = { limit: 3 };
    return p;
  };
  // getter
  let calls = 0;
  const withGetter = nested();
  getter(withGetter.plan, 'limit', () => {
    calls += 1;
    return 3;
  });
  rejects(() => queryKnowledgeImageV5(image, withGetter), 'nested plan getter');
  rejects(
    () => historyOf({ ...honest, plan: withGetter }),
    'history nested plan getter'
  );
  assert.equal(calls, 0, 'getter ran');
  // filters[0].plan with a getter
  const inFilter = planOf();
  inFilter.filters = [{ field: 'name', op: '=', value: 'a' }];
  inFilter.filters[0].plan = {};
  getter(inFilter.filters[0].plan, 'x', () => 1);
  rejects(
    () => queryKnowledgeImageV5(image, inFilter),
    'filters[0].plan getter'
  );
  // function, symbol, Date, Map
  for (const bad of [() => 1, Symbol('s'), new Date(), new Map()]) {
    const p = nested();
    p.plan.limit = bad;
    rejects(() => queryKnowledgeImageV5(image, p), 'nested plan ' + typeof bad);
    rejects(
      () => historyOf({ ...honest, plan: p }),
      'history nested plan ' + typeof bad
    );
  }
  // cycle through a nested plan
  const cyclic = nested();
  cyclic.plan.self = cyclic.plan;
  rejects(
    () => queryKnowledgeImageV5(image, cyclic),
    'cycle through nested plan'
  );
  // depth through a nested plan
  const deep = nested();
  let cursor = deep.plan;
  for (let i = 0; i < 40; i++) {
    cursor.next = {};
    cursor = cursor.next;
  }
  rejects(
    () => queryKnowledgeImageV5(image, deep),
    'depth through nested plan'
  );
  // accessor on the nested plan key itself
  const keyGetter = planOf();
  getter(keyGetter, 'plan', () => ({}));
  rejects(() => queryKnowledgeImageV5(image, keyGetter), 'plan key getter');
});

test("r6 B1: no shared reference is kept under a nested key named 'plan'", () => {
  const p = planOf();
  p.extra = { plan: { value: 'before' } };
  const result = queryKnowledgeImageV5(image, p);
  p.extra.plan.value = 'after';
  assert.equal(result.plan.extra.plan.value, 'before');
  assert.notEqual(result.plan.extra.plan, p.extra.plan);
});

test('r6 B1: hits[0].fields.plan with a getter is rejected on results and histories', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const forged = clone(result);
  forged.hits[0].fields = { plan: {} };
  getter(forged.hits[0].fields.plan, 'x', () => 1);
  rejects(
    () => verifyKnowledgeQueryResultV5(image, forged),
    'verify hits fields.plan'
  );
  rejects(() => historyOf(forged), 'history hits fields.plan');
  const entryHit = clone(result);
  entryHit.hits[0].plan = new Date();
  rejects(
    () => verifyKnowledgeQueryResultV5(image, entryHit),
    'verify hits plan Date'
  );
});

// ---- B2: policy evaluates the snapshot it verified -------------------------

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

test('r6 B2: a descriptor trap that changes hits between snapshots does not change the authorized hits', () => {
  const result = queryKnowledgeImageV5(policyImage, planOf());
  const base = evaluateKnowledgeQueryPolicyV5(
    policyImage,
    result,
    policy,
    'box:reader'
  );
  assert.equal(base.allowedHits.length, 2);
  // Count descriptor reads of 'hits' and swap the value after the first
  // complete snapshot, i.e. when a second snapshot starts.
  let hitsReads = 0;
  const target = { ...result, hits: [...result.hits] };
  const trapped = new Proxy(target, {
    getOwnPropertyDescriptor(t, key) {
      if (key === 'hits') {
        hitsReads += 1;
        if (hitsReads > 1)
          return {
            value: [],
            enumerable: true,
            writable: true,
            configurable: true,
          };
      }
      return Reflect.getOwnPropertyDescriptor(t, key);
    },
  });
  let evaluated;
  try {
    evaluated = evaluateKnowledgeQueryPolicyV5(
      policyImage,
      trapped,
      policy,
      'box:reader'
    );
  } catch {
    evaluated = undefined;
  }
  if (evaluated) {
    assert.equal(evaluated.allowedHits.length, base.allowedHits.length);
    assert.equal(evaluated.authorizationRoot, base.authorizationRoot);
  }
});

test('r6 M1: a getter on the policy is rejected, not called', () => {
  const result = queryKnowledgeImageV5(policyImage, planOf());
  let calls = 0;
  const p = clone(policy);
  const rules = p.rules;
  getter(p, 'rules', () => {
    calls += 1;
    return rules;
  });
  rejects(
    () => evaluateKnowledgeQueryPolicyV5(policyImage, result, p, 'box:reader'),
    'policy getter'
  );
  assert.equal(calls, 0);
  // a rule with a getter
  const q = clone(policy);
  getter(q.rules[0], 'effect', () => 'deny');
  rejects(
    () => evaluateKnowledgeQueryPolicyV5(policyImage, result, q, 'box:reader'),
    'policy rule getter'
  );
});

test('r6: a getter on the authorization result is rejected by its verifier', () => {
  const result = queryKnowledgeImageV5(policyImage, planOf());
  const authorization = evaluateKnowledgeQueryPolicyV5(
    policyImage,
    result,
    policy,
    'box:reader'
  );
  verifyKnowledgeAuthorizationResultV5(
    policyImage,
    result,
    policy,
    authorization
  );
  const forged = { ...authorization };
  getter(forged, 'principal', () => 'box:reader');
  rejects(
    () =>
      verifyKnowledgeAuthorizationResultV5(policyImage, result, policy, forged),
    'authorization getter'
  );
});

// ---- B3 / M2: receipts -----------------------------------------------------

const receiptImage = createKnowledgeImageV5({
  actor: 'receipt-r6',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Le cafe ouvre. cafeteria'),
      meta: { path: 'menu.md' },
    },
  ],
});
function bundle(termText, queryText) {
  const queryResult = queryKnowledgeImageV5(receiptImage, {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: {
      mode: 'all',
      terms: [{ text: termText, phrase: false }],
      rank: 'relevance',
      matcher: V2,
    },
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

test("r6 B3: a Proxy on receipt.queryResult.plan that shows 'cafe' to descriptors and 'tea' to get is rejected", () => {
  const good = bundle('cafe', 'cafe');
  assert.doesNotThrow(() =>
    verifyKnoloReceiptBundleV1(good, receiptImage.bytes)
  );
  const forged = bundle('cafe', 'tea');
  const realPlan = forged.receipt.queryResult.plan;
  const teaPlan = {
    ...realPlan,
    textQuery: {
      ...realPlan.textQuery,
      terms: [{ text: 'tea', phrase: false }],
    },
  };
  let gets = 0;
  const trappedPlan = new Proxy(
    { ...realPlan },
    {
      getOwnPropertyDescriptor(t, key) {
        return Reflect.getOwnPropertyDescriptor(t, key);
      },
      get(t, key, receiver) {
        gets += 1;
        if (typeof key === 'string' && key in teaPlan) return teaPlan[key];
        return Reflect.get(t, key, receiver);
      },
    }
  );
  forged.receipt.queryResult = {
    ...forged.receipt.queryResult,
    plan: trappedPlan,
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(forged, receiptImage.bytes),
    /query text does not match its plan|mismatch|plain object/
  );
});

test('r6 M2: getters on receipt and receipt.authorization are rejected, not called', () => {
  const good = bundle('cafe', 'cafe');
  let calls = 0;
  const auth = { ...good.receipt.authorization };
  const principal = auth.principal;
  getter(auth, 'principal', () => {
    calls += 1;
    return principal;
  });
  rejects(
    () =>
      verifyKnoloReceiptBundleV1(
        { ...good, receipt: { ...good.receipt, authorization: auth } },
        receiptImage.bytes
      ),
    'authorization getter'
  );
  const receipt = { ...good.receipt };
  const query = receipt.query;
  getter(receipt, 'query', () => {
    calls += 1;
    return query;
  });
  rejects(
    () => verifyKnoloReceiptBundleV1({ ...good, receipt }, receiptImage.bytes),
    'receipt getter'
  );
  const top = { ...good };
  getter(top, 'principal', () => {
    calls += 1;
    return 'box:reader';
  });
  rejects(
    () => verifyKnoloReceiptBundleV1(top, receiptImage.bytes),
    'bundle getter'
  );
  assert.equal(calls, 0);
});

// ---- Gemini M2: non-enumerable own fields rejected everywhere --------------

test('r6 Gemini M2: non-enumerable own fields are rejected on results, histories, entries and hits', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  for (const key of ['hits', 'planRoot', 'resultRoot', 'stateRoot']) {
    const r = clone(result);
    hide(r, key);
    rejects(
      () => verifyKnowledgeQueryResultV5(image, r),
      'result hidden ' + key
    );
    rejects(() => historyOf(r), 'append hidden ' + key);
  }
  const hitHidden = clone(result);
  hide(hitHidden.hits[0], 'objectId');
  rejects(
    () => verifyKnowledgeQueryResultV5(image, hitHidden),
    'hit hidden objectId'
  );
  const unknownHidden = clone(result);
  Object.defineProperty(unknownHidden.hits[0], 'extra', {
    value: 1,
    enumerable: false,
  });
  rejects(
    () => verifyKnowledgeQueryResultV5(image, unknownHidden),
    'hit hidden extra'
  );

  const history = historyOf(result);
  for (const key of ['entries', 'historyRoot', 'version']) {
    const h = clone(history);
    hide(h, key);
    rejects(() => verifyKnowledgeQueryHistoryV5(h), 'history hidden ' + key);
  }
  for (const key of ['at', 'entryRoot', 'plan', 'sequence']) {
    const h = clone(history);
    hide(h.entries[0], key);
    rejects(() => verifyKnowledgeQueryHistoryV5(h), 'entry hidden ' + key);
    rejects(
      () =>
        deserializeKnowledgeQueryHistoryV1(
          serializeKnowledgeQueryHistoryV1(history)
        ) && verifyKnowledgeQueryHistoryV5(h),
      'entry hidden ' + key
    );
  }
});

// ---- orderBy ---------------------------------------------------------------

test("r6 Gemini M3, r7: falsy orderBy ('', 0, false) is ignored by the history as by the query; a truthy malformed one is rejected", () => {
  for (const orderBy of ['', 0, false]) {
    const result = queryKnowledgeImageV5(image, planOf({ orderBy }));
    assert.doesNotThrow(() => historyOf(result), JSON.stringify(orderBy));
  }
  // r9: a truthy orderBy that is not a record is rejected by the query too
  // (it would be read through a prototype), and still by the history.
  for (const orderBy of ['x', []]) {
    assert.throws(
      () => queryKnowledgeImageV5(image, planOf({ orderBy })),
      /Malformed V5 query plan\./,
      JSON.stringify(orderBy)
    );
  }
  const ok = queryKnowledgeImageV5(image, planOf({ orderBy: null }));
  assert.doesNotThrow(() => historyOf(ok));
  const asc = queryKnowledgeImageV5(
    image,
    planOf({ orderBy: { field: 'name', direction: 'asc' } })
  );
  assert.doesNotThrow(() => historyOf(asc));
});

// ---- prototype pollution ---------------------------------------------------

test('r6 M3: an accessor hidden by Object.prototype.value pollution is still rejected', () => {
  const p = planOf();
  getter(p, 'limit', () => 10);
  const result = queryKnowledgeImageV5(image, planOf());
  const r = { ...result };
  getter(r, 'hits', () => result.hits);
  Object.defineProperty(Object.prototype, 'value', {
    value: 1,
    configurable: true,
    writable: true,
  });
  try {
    rejects(
      () => queryKnowledgeImageV5(image, p),
      'polluted value, plan getter'
    );
    rejects(
      () => verifyKnowledgeQueryResultV5(image, r),
      'polluted value, result getter'
    );
  } finally {
    delete Object.prototype.value;
  }
});

test('r6 M4, r7: built-ins are rejected with their own prototype; with a replaced prototype only their own data properties are copied', () => {
  const makers = [
    () => new Date(),
    () => new Map(),
    () => new Set(),
    () => /x/,
  ];
  for (const make of makers) {
    const p = planOf();
    p.extra = make();
    rejects(() => queryKnowledgeImageV5(image, p), 'own prototype');
  }
  // r7: portable JavaScript cannot tell these from records once their
  // prototype is replaced without running their methods. They are copied as
  // records of their own data properties, as main encodes them.
  for (const make of makers.slice(0, 3)) {
    for (const proto of [null, Object.prototype]) {
      const exotic = make();
      Object.setPrototypeOf(exotic, proto);
      const copy = snapshotPlanV1(planOf({ extra: exotic }), 'bad').extra;
      assert.deepEqual(Object.keys(copy), []);
      assert.equal(Object.getPrototypeOf(copy), null);
    }
  }
  // A RegExp keeps its own non-enumerable lastIndex, so it is rejected.
  const regexp = Object.setPrototypeOf(/x/, null);
  rejects(
    () => queryKnowledgeImageV5(image, planOf({ extra: regexp })),
    'regexp'
  );
  const typed = new Uint8Array(2);
  Object.setPrototypeOf(typed, Object.prototype);
  rejects(
    () => queryKnowledgeImageV5(image, planOf({ extra: typed })),
    'typed array'
  );
});

test('r6 M5: arrays are copied without Array.prototype.push or inherited index setters', () => {
  const p = planOf({
    filters: [
      { field: 'name', op: '=', value: 'a' },
      { field: 'path', op: '=', value: 'a.md' },
    ],
  });
  const before = snapshotPlanV1(p, 'bad');
  const originalPush = Array.prototype.push;
  let inheritedSets = 0;
  Object.defineProperty(Array.prototype, '0', {
    set() {
      inheritedSets += 1;
    },
    configurable: true,
  });
  Array.prototype.push = function () {
    throw new Error('push replaced');
  };
  let after;
  try {
    after = snapshotPlanV1(p, 'bad');
  } finally {
    Array.prototype.push = originalPush;
    delete Array.prototype[0];
  }
  assert.equal(inheritedSets, 0);
  assert.deepEqual(after, before);
  assert.equal(after.filters.length, 2);
  assert.equal(after.filters[1].field, 'path');
});

// ---- minors ----------------------------------------------------------------

test('r6 m2: a thrown object with a message getter is normalized to the malformed error', () => {
  const p = planOf();
  const thrown = new Error('attacker');
  let calls = 0;
  Object.defineProperty(thrown, 'message', {
    get() {
      calls += 1;
      return 'attacker';
    },
  });
  const trapped = new Proxy(p, {
    ownKeys() {
      throw thrown;
    },
  });
  assert.throws(
    () => queryKnowledgeImageV5(image, trapped),
    (error) =>
      error instanceof Error &&
      /plain object|data properties/.test(error.message)
  );
  assert.equal(calls, 0);
});

test('r6 Gemini m3: an array length that is not a non-negative safe integer is rejected', () => {
  const p = planOf();
  const trapped = new Proxy([], {
    getOwnPropertyDescriptor(t, key) {
      if (key === 'length')
        return {
          value: -1,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      return Reflect.getOwnPropertyDescriptor(t, key);
    },
    ownKeys() {
      return [];
    },
  });
  p.filters = trapped;
  rejects(() => queryKnowledgeImageV5(image, p), 'length -1');
});

test('r6: a receipt bundle that is valid JSON-shaped data still verifies', () => {
  const good = bundle('cafe', 'cafe');
  assert.equal(
    verifyKnoloReceiptBundleV1(clone(good), receiptImage.bytes).ok,
    true
  );
});

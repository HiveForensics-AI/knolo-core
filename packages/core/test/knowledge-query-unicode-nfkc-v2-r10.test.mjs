import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { snapshotPlanV1 } from '../dist/knowledge_query_v5.js';
import {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnoloReceiptBundleV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

// Round 10. Threat model: a caller-supplied value may be hostile (accessors,
// Proxies, odd shapes, non-records); the process's own built-ins are not
// polluted, as on main. These tests stay inside that model.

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
  actor: 'r10',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Le cafe ouvre.'),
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
const filter = { field: 'name', op: '=', value: 'a' };
// A Proxy over a one-element array whose ownKeys trap reports keys.
const reporting = (keys) =>
  new Proxy([filter], {
    ownKeys: () => keys,
  });

test('r10 A-M2: an array snapshot checks the whole key set, not only its size', () => {
  // Same count as ["0", "length"], but another key in place of the index.
  throwsMalformed(
    () => snap(planOf({ filters: reporting(['x', 'length']) })),
    'extra string key'
  );
  throwsMalformed(
    () => snap(planOf({ filters: reporting([Symbol('s'), 'length']) })),
    'symbol key'
  );
  throwsMalformed(
    () => snap(planOf({ filters: reporting(['length', 'x']) })),
    'length first'
  );
  // A pure permutation: the right keys, in the wrong order.
  throwsMalformed(
    () => snap(planOf({ filters: reporting(['length', '0']) })),
    'permuted keys'
  );
  // An invalid key list is rejected before any descriptor of its keys is
  // requested: only the "length" descriptor is read.
  for (const keys of [
    ['x', 'length'],
    [Symbol('s'), 'length'],
    ['length', 'x'],
    ['length', '0'],
  ]) {
    const asked = [];
    const target = [filter];
    const counting = new Proxy(target, {
      ownKeys: () => keys,
      getOwnPropertyDescriptor: (t, key) => {
        asked.push(String(key));
        return Reflect.getOwnPropertyDescriptor(t, key);
      },
    });
    throwsMalformed(
      () => snap(planOf({ filters: counting })),
      'descriptors ' + keys.map(String).join(',')
    );
    assert.deepEqual(asked, ['length'], keys.map(String).join(','));
  }
  // The order Reflect.ownKeys gives for an ordinary array is accepted.
  assert.deepEqual(
    snap(planOf({ filters: reporting(['0', 'length']) })).filters[0].value,
    'a'
  );
  assert.equal(snap(planOf({ filters: [filter] })).filters.length, 1);
  // An ordinary array with an extra own key is still rejected.
  const extra = [filter];
  extra.x = 1;
  throwsMalformed(() => snap(planOf({ filters: extra })), 'extra own key');
});

test('r10 A-M1: appending to an empty history works and gives sequence 1', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    5
  );
  assert.equal(history.entries.length, 1);
  assert.equal(history.entries[0].sequence, 1);
  const next = appendKnowledgeQueryHistoryV5(history, result, 5);
  assert.equal(next.entries[1].sequence, 2);
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(next, result, 3),
    /V5 query history time cannot move backwards\./
  );
  const bytes = serializeKnowledgeQueryHistoryV1(next);
  assert.doesNotThrow(() =>
    verifyKnowledgeQueryHistoryV5(deserializeKnowledgeQueryHistoryV1(bytes))
  );
});

test('r10 A-M6 / B-B1: decoded history fields are own data of the decoder', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const bytes = serializeKnowledgeQueryHistoryV1(
    appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), result, 1)
  );
  const decoded = deserializeKnowledgeQueryHistoryV1(bytes);
  const plan = decoded.entries[0].plan;
  for (const key of Object.keys(plan)) {
    const descriptor = Object.getOwnPropertyDescriptor(plan, key);
    assert.equal(Object.hasOwn(descriptor, 'value'), true, key);
  }
  assert.equal(Object.hasOwn(plan, 'orderBy'), false);
  assert.equal(Object.hasOwn(plan, 'joins'), false);
  assert.deepEqual(
    serializeKnowledgeQueryHistoryV1(decoded),
    bytes,
    'decoding then encoding gives the same bytes'
  );
});

test('r10 B-M3 / A-m2: policy messages differ between evaluation and bundles, as documented', () => {
  const result = queryKnowledgeImageV5(image, planOf());
  const POLICY_MESSAGE =
    'V5 policy must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';
  for (const bad of [null, [], 1, 'x'])
    assert.throws(
      () =>
        evaluateKnowledgeQueryPolicyV5(
          image,
          result,
          bad,
          'box:reader',
          'query'
        ),
      { message: POLICY_MESSAGE },
      JSON.stringify(bad)
    );
});

// The evidence digest as it was before main #1176 (5ef4042,
// receipt_bundle.ts canonicalizeJson): a "__proto__" key is dropped by the
// assignment into the sorted copy. Since #1176 main keeps that key.
function dropProtoCanonicalizeJson(value) {
  if (Array.isArray(value)) return value.map(dropProtoCanonicalizeJson);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort())
      if (value[key] !== undefined)
        sorted[key] = dropProtoCanonicalizeJson(value[key]);
    return sorted;
  }
  return value;
}
function keepProtoCanonicalizeJson(value) {
  if (Array.isArray(value)) return value.map(keepProtoCanonicalizeJson);
  if (value && typeof value === 'object') {
    const sorted = Object.create(null);
    for (const key of Object.keys(value).sort())
      if (value[key] !== undefined)
        Object.defineProperty(sorted, key, {
          value: keepProtoCanonicalizeJson(value[key]),
          enumerable: true,
          writable: true,
          configurable: true,
        });
    return sorted;
  }
  return value;
}
const sha = (text) => createHash('sha256').update(text).digest('hex');
// Since main #1176 (receipt bundle canonicalization writes keys with
// defineProperty on a null-prototype object), main's digest keeps an own
// "__proto__" key.
const mainDigest = (body) =>
  sha(JSON.stringify(keepProtoCanonicalizeJson(body)));

test('r10 A-M7: the evidence digest is main\'s, including a "__proto__" key (kept since main #1176)', () => {
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const bodyOf = (outcome) => ({
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256,
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_kite_verify',
    graphSha256: null,
    outcome,
  });
  const bundleOf = (body, recordDigest) => ({
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: { byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: { ...body, recordDigest },
  });
  const outcomes = [
    '{"ok":true,"status":"SATISFIED","code":"ok"}',
    '{"ok":true,"status":"SATISFIED","code":"ok","roots":{"__proto__":"sha256-a"}}',
    '{"ok":true,"status":"SATISFIED","code":"ok","roots":{"__proto__":"text","a":"1"}}',
    '{"ok":true,"status":"SATISFIED","code":"ok","roots":{"z":"1","a":"2"}}',
  ];
  for (const text of outcomes) {
    const body = bodyOf(JSON.parse(text));
    const digest = mainDigest(body);
    assert.equal(
      verifyKnoloReceiptBundleV1(bundleOf(body, digest), image.bytes).ok,
      true,
      text
    );
    // A digest over the text that drops "__proto__" is not main's digest.
    if (text.includes('__proto__')) {
      const dropped = sha(JSON.stringify(dropProtoCanonicalizeJson(body)));
      assert.notEqual(dropped, digest);
      assert.throws(
        () => verifyKnoloReceiptBundleV1(bundleOf(body, dropped), image.bytes),
        /Receipt bundle record digest mismatch\./,
        text
      );
    }
  }
});

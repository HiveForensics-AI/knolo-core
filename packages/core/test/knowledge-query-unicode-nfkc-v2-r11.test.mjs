import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  verifyKnoloReceiptBundleV1,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

// Round 11. Same threat model as round 10: a caller-supplied value may be
// hostile (accessors, Proxies, odd shapes, non-records); the process's own
// built-ins are not polluted, as on main.

const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  actor: 'r11',
  policy: {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'box:reader',
        kind: 'chunk',
      },
    ],
  },
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Le cafe ouvre.'),
      meta: { name: 'a', path: 'a.md' },
    },
  ],
});

// Counts the object references of a plain value the way one snapshot does:
// once per reference occurrence, shared references included; the properties
// of a shared object are counted once, on its first occurrence, because the
// snapshot memoizes it.
function countReferences(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return 0;
  if (seen.has(value)) return 1;
  seen.add(value);
  let count = 1;
  for (const key of Object.keys(value))
    count += countReferences(value[key], seen);
  return count;
}

const malformedHistory = (error) =>
  error.message === 'Malformed V5 query history.' ||
  error.message === 'Malformed V5 query history plan.';

// A one-entry history with an extra field on its entry: extra entry fields
// are kept and are not covered by the roots, so they can fill the budget of
// a history that still verifies.
function historyWithExtra(result, extraObjects) {
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  history.entries[0].extra = Array(extraObjects).fill({});
  return history;
}

test('r11 B1: append never returns a history over the object-reference budget', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  // 5 references without the extra field, plus the extra array and its items.
  const full = historyWithExtra(result, 999_994);
  assert.equal(countReferences(full), 1_000_000);
  assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(full));
  // The new entry adds references: the final history would be over the
  // budget, so the append fails instead of returning it. The budget can run
  // out while a plan is walked, so the message can be the plan message.
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(full, result, 2),
    malformedHistory
  );

  // Just below: the append succeeds, and the history it returns is exactly
  // at the budget and verifies.
  const below = historyWithExtra(result, 999_991);
  const next = appendKnowledgeQueryHistoryV5(below, result, 2);
  assert.equal(next.entries.length, 2);
  assert.equal(next.entries[0].extra.length, 999_991);
  assert.equal(countReferences(next), 1_000_000);
  assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(next));
  // One more extra object: the result would hold 1,000,001 references.
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(
        historyWithExtra(result, 999_992),
        result,
        2
      ),
    malformedHistory
  );

  // Extra fields are not serialized, so the serialized form is small; what
  // comes back verifies.
  const bytes = serializeKnowledgeQueryHistoryV1(next);
  assert.doesNotThrow(() =>
    verifyKnowledgeQueryHistoryV5(deserializeKnowledgeQueryHistoryV1(bytes))
  );
});

test('r11 B1: a small history append still returns a verifiable history', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  let history = createKnowledgeQueryHistoryV5();
  for (let at = 1; at <= 3; at++) {
    history = appendKnowledgeQueryHistoryV5(history, result, at);
    assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(history));
  }
  assert.equal(history.entries.length, 3);
});

test('r11 M1: a hit with an own "__proto__" key is kept and fails verification, unlike main', () => {
  for (const value of [0, null, 'x', { nested: 1 }]) {
    const result = queryKnowledgeImageV5(image, 'FROM chunk');
    assert.equal(result.hits.length, 1);
    assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, result));
    Object.defineProperty(result.hits[0], '__proto__', {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    // main assigned hit fields into an ordinary object, which drops an own
    // "__proto__" key, so main accepted this result. The snapshot defines it
    // as an own field, so it stays in the canonical bytes as an extra field.
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, result),
      { message: 'V5 query result root mismatch.' },
      String(typeof value)
    );
  }
  // An extra ordinary key fails the same way.
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  result.hits[0].extra = 0;
  assert.throws(() => verifyKnowledgeQueryResultV5(image, result), {
    message: 'V5 query result root mismatch.',
  });
});

test('r12 m1: countReferences counts a shared object once, plus one per later occurrence', () => {
  const leaf = {};
  const shared = { leaf };
  assert.equal(countReferences({ left: shared, right: shared }), 4);
  assert.equal(countReferences({ a: leaf, b: leaf, c: [leaf] }), 5);
});

test('r12 B1: prototypes of the histories returned by append and deserialize', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const appended = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  const decoded = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(appended)
  );
  for (const history of [createKnowledgeQueryHistoryV5(), appended, decoded]) {
    // The envelope and the entries are rebuilt as ordinary objects.
    assert.equal(Object.getPrototypeOf(history), Object.prototype);
    assert.equal(Object.getPrototypeOf(history.entries), Array.prototype);
    for (const entry of history.entries) {
      assert.equal(Object.getPrototypeOf(entry), Object.prototype);
      // Their plans come from the generic snapshot: null-prototype records.
      assert.equal(Object.getPrototypeOf(entry.plan), null);
    }
  }
});

test('r12 B2: a hit field whose value is undefined is omitted, "__proto__" included', () => {
  const define = (hit, key) =>
    Object.defineProperty(hit, key, {
      value: undefined,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  for (const key of ['__proto__', 'extra']) {
    const result = queryKnowledgeImageV5(image, 'FROM chunk');
    define(result.hits[0], key);
    assert.equal(Object.hasOwn(result.hits[0], key), true, key);
    assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, result), key);
  }
  // A defined value of the same key is rejected (r11 M1).
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  Object.defineProperty(result.hits[0], '__proto__', {
    value: null,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  assert.throws(() => verifyKnowledgeQueryResultV5(image, result), {
    message: 'V5 query result root mismatch.',
  });
});

test('r12 B3: falsy joins is ignored by the query while falsy orderBy is rejected (since main #1654); history rejects both in memory', () => {
  const base = queryKnowledgeImageV5(image, 'FROM chunk').plan;
  const baseResult = queryKnowledgeImageV5(image, base);
  for (const falsy of [null, false, 0, '']) {
    assert.throws(
      () => queryKnowledgeImageV5(image, { ...base, orderBy: falsy }),
      { message: 'Malformed V5 query plan ordering.' },
      'orderBy ' + JSON.stringify(falsy)
    );
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          createKnowledgeQueryHistoryV5(),
          { ...baseResult, plan: { ...baseResult.plan, orderBy: falsy } },
          1
        ),
      { message: 'Malformed V5 query history ordering.' },
      'orderBy ' + JSON.stringify(falsy)
    );
    const result = queryKnowledgeImageV5(image, { ...base, joins: falsy });
    assert.equal(Object.hasOwn(result.plan, 'joins'), true, 'joins');
    assert.equal(result.plan.joins, falsy, 'joins ' + JSON.stringify(falsy));
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          createKnowledgeQueryHistoryV5(),
          result,
          1
        ),
      { message: 'Malformed V5 query history joins.' },
      'joins ' + JSON.stringify(falsy)
    );
  }
  // An empty join list is a list, not a falsy value: it round-trips.
  const result = queryKnowledgeImageV5(image, { ...base, joins: [] });
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  const decoded = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(history)
  );
  assert.deepEqual(decoded.entries[0].plan.joins, []);
});

test('r12 B4: a history entry that is an array with the entry fields is rejected', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  history.entries[0] = Object.assign([], history.entries[0]);
  assert.throws(() => verifyKnowledgeQueryHistoryV5(history), {
    message: 'Malformed V5 query history.',
  });
});

// Conflict resolution onto main (051d5ff): the bundle and the history are
// each snapshotted once, and the snapshot reports what main reports, where
// main reports it, without walking an array by its length.

const bundlePolicy = {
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
const bundleImage = createKnowledgeImageV5({
  actor: 'r11-bundle',
  policy: bundlePolicy,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('billing note'),
      meta: { path: 'skills/SKILL.md' },
    },
  ],
});
const bundleExpression = 'FROM chunk SEARCH "billing" LIMIT 5';

function makeBundle() {
  const queryResult = queryKnowledgeImageV5(bundleImage, bundleExpression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    bundleImage,
    queryResult,
    bundlePolicy,
    'box:reader',
    'query'
  );
  const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const hit = authorization.allowedHits[0];
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: sha256(bundleImage.bytes),
      stateRoot: bundleImage.stateRoot,
    },
    principal: 'box:reader',
    policy: bundlePolicy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v1',
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256: sha256(bundleImage.bytes),
      stateRoot: bundleImage.stateRoot,
      query: bundleExpression,
      match: 'all',
      hitCount: authorization.allowedHits.length,
      durationMs: 4,
      queryResult,
      authorization,
      returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
    },
  };
}

const sparse = (length) => {
  const array = [];
  array.length = length;
  return array;
};

// An array whose length is 2^32 - 1 but that owns no index: walking it by
// its length would take billions of steps.
const lengthBomb = (fill) => {
  const target = [];
  target.length = 0xffffffff;
  return new Proxy(target, {
    getOwnPropertyDescriptor(t, key) {
      if (key === 'length') return Reflect.getOwnPropertyDescriptor(t, key);
      return fill === undefined
        ? undefined
        : { value: fill, enumerable: true, writable: true, configurable: true };
    },
    ownKeys() {
      return fill === undefined ? [] : ['length'];
    },
  });
};

const verifyBundle = (bundle) =>
  verifyKnoloReceiptBundleV1(bundle, bundleImage.bytes);

test('r14 B1: a hostile error thrown by a bundle trap is neither inspected nor rethrown', () => {
  let messageReads = 0;
  const thrown = new Error('trap');
  Object.defineProperty(thrown, 'message', {
    get() {
      messageReads += 1;
      return 'Unsupported receipt bundle.';
    },
  });
  const bundle = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw thrown;
      },
    }
  );
  assert.throws(
    () => verifyBundle(bundle),
    (error) => {
      assert.notEqual(error, thrown);
      assert.equal(error.message, 'Unsupported receipt bundle.');
      return true;
    }
  );
  assert.equal(messageReads, 0);
});

test('r14 B2: array length bombs in receipt.returned and history entries are rejected quickly', () => {
  const span = makeBundle().receipt.returned[0];
  for (const fill of [undefined, span]) {
    const bundle = makeBundle();
    bundle.receipt.returned = lengthBomb(
      fill === undefined ? undefined : { ...span }
    );
    const started = Date.now();
    assert.throws(() => verifyBundle(bundle));
    assert.ok(Date.now() - started < 5000);
  }
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    queryKnowledgeImageV5(image, 'FROM chunk'),
    1
  );
  for (const fill of [undefined, 0]) {
    const started = Date.now();
    assert.throws(
      () =>
        verifyKnowledgeQueryHistoryV5({
          ...history,
          entries: lengthBomb(fill),
        }),
      { message: 'Malformed V5 query history entry.' }
    );
    assert.ok(Date.now() - started < 5000);
  }
});

test('r14 M1: main messages and their order are kept for inherited envelopes and sparse arrays', () => {
  assert.equal(verifyBundle(makeBundle()).ok, true);
  assert.throws(() => verifyBundle(Object.create(makeBundle())), {
    message: 'Unsupported receipt bundle.',
  });
  const inheritedRedacted = makeBundle();
  inheritedRedacted.redacted = Object.create({ caller: true });
  assert.throws(() => verifyBundle(inheritedRedacted), {
    message: 'Receipt bundle redaction must name the caller.',
  });
  const badVersionRedacted = makeBundle();
  badVersionRedacted.version = 'bad';
  badVersionRedacted.redacted = Object.create({ caller: true });
  assert.throws(() => verifyBundle(badVersionRedacted), {
    message: 'Unsupported receipt bundle.',
  });
  const sparseReturned = makeBundle();
  sparseReturned.receipt.returned = sparse(1);
  assert.throws(() => verifyBundle(sparseReturned), {
    message: 'Query receipt returned entries are invalid.',
  });
  const badVersionSparse = makeBundle();
  badVersionSparse.version = 'bad';
  badVersionSparse.type = 'knolo-mcp-evidence-receipt-v1';
  badVersionSparse.receipt.returned = sparse(1);
  assert.throws(() => verifyBundle(badVersionSparse), {
    message: 'Unsupported receipt bundle.',
  });
  const evidenceSparse = makeBundle();
  evidenceSparse.type = 'knolo-mcp-evidence-receipt-v1';
  evidenceSparse.receipt.returned = sparse(1);
  assert.throws(() => verifyBundle(evidenceSparse), {
    message: 'Receipt version does not match the bundle type.',
  });

  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  verifyKnowledgeQueryHistoryV5(history);
  const sparseEntries = new Array(2);
  sparseEntries[0] = history.entries[0];
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, entries: sparseEntries }),
    { message: 'Malformed V5 query history entry.' }
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...history,
        version: 2,
        entries: new Array(1),
        historyRoot: 'bad',
      }),
    { message: 'Malformed V5 query history.' }
  );
});

test('r14 m1: deserialized falsy orderBy and joins, and CBOR floats, get the messages of main #1230', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  const decoded = () =>
    decodeCanonicalCbor(serializeKnowledgeQueryHistoryV1(history));
  for (const falsy of [null, false, 0n, '']) {
    const orderBy = decoded();
    orderBy.entries[0].plan.orderBy = falsy;
    assert.throws(
      () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(orderBy)),
      { message: 'Malformed V5 query history record.' }
    );
    const joins = decoded();
    joins.entries[0].plan.joins = falsy;
    assert.throws(
      () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(joins)),
      { message: 'Malformed V5 query history joins.' }
    );
  }
  const withFilter = queryKnowledgeImageV5(image, {
    ...result.plan,
    filters: [{ field: 'path', op: '=', value: 'a.md' }],
  });
  const filtered = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    withFilter,
    1
  );
  const bytes = Buffer.from(serializeKnowledgeQueryHistoryV1(filtered));
  const value = Buffer.from(canonicalCbor('a.md'));
  const at = bytes.indexOf(value);
  assert.ok(at > 0);
  // CBOR float64 1.5: the decoder rejects floats before the history is read.
  const floated = Buffer.concat([
    bytes.subarray(0, at),
    Buffer.from([0xfb, 0x3f, 0xf8, 0, 0, 0, 0, 0, 0]),
    bytes.subarray(at + value.length),
  ]);
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(new Uint8Array(floated)),
    { message: 'Unsupported V5 CBOR value.' }
  );
  for (const bad of [1.5, -0, NaN]) {
    const inMemory = structuredClone(filtered);
    inMemory.entries[0].plan.filters[0].value = bad;
    assert.throws(() => verifyKnowledgeQueryHistoryV5(inMemory), {
      message: 'Malformed V5 query history filter.',
    });
  }
});

test('entries and receipt.returned reject extra string, symbol, accessor and non-enumerable keys on empty and non-empty arrays without calling getters', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const validHistory = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  const sampleEntry = validHistory.entries[0];
  const sampleReturned = {
    objectId: result.hits[0].objectId,
    kind: result.hits[0].kind,
    score: result.hits[0].score,
  };
  const sym = Symbol('extra');
  let getterCalls = 0;

  const variants = [
    {
      name: 'extra string key',
      mutate: (arr) => {
        arr.extra = 1;
      },
    },
    {
      name: 'symbol key',
      mutate: (arr) => {
        arr[sym] = 1;
      },
    },
    {
      name: 'accessor property',
      mutate: (arr) => {
        Object.defineProperty(arr, 'trap', {
          enumerable: true,
          get() {
            getterCalls += 1;
            return 1;
          },
        });
      },
    },
    {
      name: 'non-enumerable property',
      mutate: (arr) => {
        Object.defineProperty(arr, 'hidden', {
          enumerable: false,
          value: 1,
        });
      },
    },
  ];

  for (const empty of [true, false]) {
    for (const variant of variants) {
      const entries = empty ? [] : [structuredClone(sampleEntry)];
      variant.mutate(entries);
      assert.throws(
        () =>
          verifyKnowledgeQueryHistoryV5({
            ...validHistory,
            entries,
          }),
        { message: 'Malformed V5 query history.' },
        `entries empty=${empty} ${variant.name}`
      );

      const returned = empty ? [] : [structuredClone(sampleReturned)];
      variant.mutate(returned);
      const bundle = {
        version: 'knolo-receipt-bundle-v1',
        type: 'openclaw-knolo-query-v1',
        pack: {
          byteSha256: image.byteSha256,
          stateRoot: image.stateRoot,
        },
        receipt: {
          version: 1,
          type: 'openclaw-knolo-query-v1',
          receiptId: 'qr_test',
          returned,
        },
      };
      assert.throws(
        () => verifyKnoloReceiptBundleV1(bundle, image.bytes),
        {
          message:
            'Receipt bundle must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.',
        },
        `returned empty=${empty} ${variant.name}`
      );
    }
  }
  assert.equal(getterCalls, 0);
});

test('root receipt bundle version and type descriptors are read at most once even on error', () => {
  let versionDescriptorReads = 0;
  let typeDescriptorReads = 0;
  const target = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    redacted: Object.create({ caller: 'inherited' }),
  };
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(obj, key) {
      if (key === 'version') {
        versionDescriptorReads += 1;
        return {
          value:
            versionDescriptorReads === 1
              ? 'knolo-receipt-bundle-v1'
              : 'tampered',
          writable: true,
          enumerable: true,
          configurable: true,
        };
      }
      if (key === 'type') {
        typeDescriptorReads += 1;
      }
      return Reflect.getOwnPropertyDescriptor(obj, key);
    },
  });
  assert.throws(() => verifyKnoloReceiptBundleV1(proxy, image.bytes), {
    message: 'Receipt bundle redaction must name the caller.',
  });
  assert.equal(versionDescriptorReads, 1);
  assert.equal(typeDescriptorReads, 1);
});

test('root receipt bundle version and type descriptor reads are not retried when the first read throws', () => {
  for (const failingKey of ['version', 'type']) {
    let versionReads = 0;
    let typeReads = 0;
    const target = {
      version: 'knolo-receipt-bundle-v1',
      type: 'openclaw-knolo-query-v1',
      redacted: { caller: 'agent-a' },
    };
    const proxy = new Proxy(target, {
      getOwnPropertyDescriptor(obj, key) {
        if (key === 'version') {
          versionReads += 1;
          if (failingKey === 'version') throw new Error('boom version');
        }
        if (key === 'type') {
          typeReads += 1;
          if (failingKey === 'type') throw new Error('boom type');
        }
        return Reflect.getOwnPropertyDescriptor(obj, key);
      },
    });
    assert.throws(
      () => verifyKnoloReceiptBundleV1(proxy, image.bytes),
      {
        message:
          'Receipt bundle must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.',
      },
      failingKey
    );
    assert.equal(versionReads, 1, `versionReads for ${failingKey}`);
    assert.equal(
      typeReads,
      failingKey === 'version' ? 0 : 1,
      `typeReads for ${failingKey}`
    );
  }
});

function makeValidReceiptBundle(returned = []) {
  const plan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
  };
  const queryResult = queryKnowledgeImageV5(image, plan);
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
    ],
  };
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-18T00:00:00.000Z',
    imageId: 'r11-img',
    byteSha256,
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    query: 'cafe',
    match: authorization.allowedHits.length ? 'all' : 'none',
    hitCount: authorization.allowedHits.length,
    queryResult,
    authorization,
    returned,
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: { byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...body,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
    },
  };
}

test('empty and non-empty entries and returned arrays whose Reflect.ownKeys throws are rejected from valid fixtures', () => {
  const brokenEmpty = () =>
    new Proxy([], {
      ownKeys() {
        return [];
      },
    });
  const brokenNonEmpty = (items) =>
    new Proxy(items, {
      ownKeys() {
        return [];
      },
    });

  // Start from genuinely valid empty and non-empty histories and verify they pass before mutation.
  const validEmptyHistory = createKnowledgeQueryHistoryV5();
  assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(validEmptyHistory));
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...validEmptyHistory,
        entries: brokenEmpty(),
      }),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      !(error instanceof RangeError) &&
      error.message === 'Malformed V5 query history.'
  );

  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const validNonEmptyHistory = appendKnowledgeQueryHistoryV5(
    validEmptyHistory,
    result,
    1
  );
  assert.doesNotThrow(() =>
    verifyKnowledgeQueryHistoryV5(validNonEmptyHistory)
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...validNonEmptyHistory,
        entries: brokenNonEmpty([
          structuredClone(validNonEmptyHistory.entries[0]),
        ]),
      }),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      !(error instanceof RangeError) &&
      error.message === 'Malformed V5 query history entry.'
  );

  // Start from a genuinely valid receipt bundle and verify it passes before mutation.
  const validEmptyBundle = makeValidReceiptBundle([]);
  assert.doesNotThrow(() =>
    verifyKnoloReceiptBundleV1(validEmptyBundle, image.bytes)
  );
  const receiptMsg =
    'Receipt bundle must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        {
          ...validEmptyBundle,
          receipt: { ...validEmptyBundle.receipt, returned: brokenEmpty() },
        },
        image.bytes
      ),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      !(error instanceof RangeError) &&
      error.message === receiptMsg
  );

  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        {
          ...validEmptyBundle,
          receipt: {
            ...validEmptyBundle.receipt,
            returned: brokenNonEmpty([{ objectId: result.hits[0].objectId }]),
          },
        },
        image.bytes
      ),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      !(error instanceof RangeError) &&
      (error.message === receiptMsg ||
        error.message === 'Sparse arrays are not supported in V5 CBOR.')
  );
});

test('verifyKnowledgeQueryHistoryV5 preserves main 077963d hardening against at: -0', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const validAtZero = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    0
  );
  assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(validAtZero));
  // CBOR encodes -0 and 0 identically, so roots match, yet verify must still reject at: -0.
  const tampered = structuredClone(validAtZero);
  tampered.entries[0].at = -0;
  assert.throws(() => verifyKnowledgeQueryHistoryV5(tampered), {
    message: 'Malformed V5 query history entry.',
  });
});

test('snapshot recursion depth limit (1024) and cycle rejection trigger before JS stack overflow', () => {
  // Build an object nested deeper than 1024 levels without recursion.
  let deep = { leaf: true };
  for (let i = 0; i < 1100; i += 1) {
    deep = { child: deep };
  }
  const deepPlan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 1,
    extra: deep,
  };
  assert.throws(
    () => queryKnowledgeImageV5(image, deepPlan),
    (error) =>
      error instanceof Error &&
      !(error instanceof RangeError) &&
      error.message ===
        'V5 query plan must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.'
  );

  // Cyclic object must be rejected cleanly, never overflowing the stack.
  const cyclic = {};
  cyclic.self = cyclic;
  const cyclicPlan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 1,
    extra: cyclic,
  };
  assert.throws(
    () => queryKnowledgeImageV5(image, cyclicPlan),
    (error) =>
      error instanceof Error &&
      !(error instanceof RangeError) &&
      error.message ===
        'V5 query plan must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.'
  );

  // Shared DAG reused across multiple depths stays bounded and produces a deterministic result.
  let dag = { v: 1 };
  for (let i = 0; i < 8; i += 1) {
    dag = { a: dag, b: dag };
  }
  const dagPlan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 1,
    extra: dag,
  };
  // Memoized DAG has 9 unique objects and 16 internal edges (17 references including plan.extra) -> executes fast without exponential blowup.
  const res = queryKnowledgeImageV5(image, dagPlan);
  assert.equal(res.version, 1);
});

test('entries and receipt.returned reject a Proxy whose ownKeys puts extra key before length', () => {
  const result = queryKnowledgeImageV5(image, 'FROM chunk');
  const validHistory = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  const extraBeforeLength = (target) =>
    new Proxy(target, {
      ownKeys() {
        return ['extra', 'length'];
      },
      getOwnPropertyDescriptor(obj, key) {
        if (key === 'extra') {
          return {
            value: 1,
            writable: true,
            enumerable: true,
            configurable: true,
          };
        }
        return Reflect.getOwnPropertyDescriptor(obj, key);
      },
    });

  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...validHistory,
        entries: extraBeforeLength([structuredClone(validHistory.entries[0])]),
      }),
    { message: 'Malformed V5 query history.' }
  );

  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        {
          version: 'knolo-receipt-bundle-v1',
          type: 'openclaw-knolo-query-v1',
          pack: {
            byteSha256: image.byteSha256,
            stateRoot: image.stateRoot,
          },
          receipt: {
            version: 1,
            type: 'openclaw-knolo-query-v1',
            receiptId: 'qr_test',
            returned: extraBeforeLength([
              {
                objectId: result.hits[0].objectId,
                kind: result.hits[0].kind,
                score: result.hits[0].score,
              },
            ]),
          },
        },
        image.bytes
      ),
    {
      message:
        'Receipt bundle must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.',
    }
  );
});

test('sparse array aliased between receipt.returned and a dense array field rejects identically regardless of key order', () => {
  const sparse = new Array(1);
  const expectedMsg =
    'Receipt bundle must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.';

  // Case 1: returned visited BEFORE policy.rules (sparse array cached during bundleReturned)
  const bundleReturnedFirst = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: image.byteSha256,
      stateRoot: image.stateRoot,
    },
    receipt: {
      version: 1,
      type: 'openclaw-knolo-query-v1',
      receiptId: 'qr_sparse_alias_1',
      returned: sparse,
    },
    policy: {
      rules: sparse,
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(bundleReturnedFirst, image.bytes),
    { message: expectedMsg }
  );

  // Case 2: policy.rules visited BEFORE returned
  const bundleDenseFirst = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: image.byteSha256,
      stateRoot: image.stateRoot,
    },
    policy: {
      rules: sparse,
    },
    receipt: {
      version: 1,
      type: 'openclaw-knolo-query-v1',
      receiptId: 'qr_sparse_alias_2',
      returned: sparse,
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(bundleDenseFirst, image.bytes),
    { message: expectedMsg }
  );
});

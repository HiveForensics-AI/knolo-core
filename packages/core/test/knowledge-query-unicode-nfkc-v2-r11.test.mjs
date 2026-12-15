import assert from 'node:assert/strict';
import test from 'node:test';

import { decodeCanonicalCbor } from '../dist/index.js';

import {
  appendKnowledgeQueryHistoryV5,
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

test('r12 B3: falsy orderBy and joins are ignored in memory, kept in the bytes, and rejected by deserialization', () => {
  const base = queryKnowledgeImageV5(image, 'FROM chunk').plan;
  for (const falsy of [null, false, 0, '']) {
    for (const field of ['orderBy', 'joins']) {
      const result = queryKnowledgeImageV5(image, { ...base, [field]: falsy });
      const history = appendKnowledgeQueryHistoryV5(
        createKnowledgeQueryHistoryV5(),
        result,
        1
      );
      assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(history));
      const bytes = serializeKnowledgeQueryHistoryV1(history);
      // The falsy value is kept in the serialized plan.
      const raw = decodeCanonicalCbor(bytes);
      const rawPlan = raw.entries[0].plan;
      assert.equal(Object.hasOwn(rawPlan, field), true, field);
      assert.equal(
        rawPlan[field],
        falsy === 0 ? 0n : falsy,
        field + ' ' + JSON.stringify(falsy)
      );
      assert.throws(
        () => deserializeKnowledgeQueryHistoryV1(bytes),
        {
          message:
            field === 'orderBy'
              ? 'Malformed V5 query history record.'
              : 'Malformed V5 query history joins.',
        },
        field + ' ' + JSON.stringify(falsy)
      );
    }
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

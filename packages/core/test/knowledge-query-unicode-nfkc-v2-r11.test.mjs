import assert from 'node:assert/strict';
import test from 'node:test';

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
// once per reference occurrence, shared references included.
function countReferences(value) {
  if (value === null || typeof value !== 'object') return 0;
  let count = 1;
  for (const key of Object.keys(value)) count += countReferences(value[key]);
  return count;
}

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
    (error) =>
      error.message === 'Malformed V5 query history.' ||
      error.message === 'Malformed V5 query history plan.'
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
  assert.throws(() =>
    appendKnowledgeQueryHistoryV5(historyWithExtra(result, 999_992), result, 2)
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

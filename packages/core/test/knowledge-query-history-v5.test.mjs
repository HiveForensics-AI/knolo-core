import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  decodeCanonicalCbor,
  deserializeKnowledgeQueryHistoryV1,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

test('V5 query history is append-only, deterministic, and replay-verifiable', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  const first = queryKnowledgeImageV5(image, 'FROM source LIMIT 10');
  const second = queryKnowledgeImageV5(
    image,
    'FROM * SEARCH "history" LIMIT 10'
  );
  const empty = createKnowledgeQueryHistoryV5();
  const recorded = appendKnowledgeQueryHistoryV5(empty, first, 10);
  const complete = appendKnowledgeQueryHistoryV5(recorded, second, 20);
  verifyKnowledgeQueryHistoryV5(complete);
  assert.equal(complete.entries.length, 2);
  assert.equal(complete.entries[0].sequence, 1);
  assert.equal(complete.entries[1].sequence, 2);
  assert.deepEqual(
    deserializeKnowledgeQueryHistoryV1(
      serializeKnowledgeQueryHistoryV1(complete)
    ),
    complete
  );
  assert.equal(
    appendKnowledgeQueryHistoryV5(empty, first, 10).historyRoot,
    recorded.historyRoot
  );
});

test('V5 query history rejects backwards time and tampering', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  const result = queryKnowledgeImageV5(image, 'FROM source LIMIT 1');
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    10
  );
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(history, result, 9),
    /backwards/i
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...history,
        historyRoot: 'sha256-' + '0'.repeat(64),
      }),
    /root/i
  );
  const tampered = {
    ...history,
    entries: [
      { ...history.entries[0], resultRoot: 'sha256-' + '1'.repeat(64) },
    ],
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(tampered),
    /entry root|plan root/i
  );
});

test('V5 query history round-trips a textQuery plan', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing notes'),
        meta: { path: 'billing.md' },
      },
    ],
  });
  const result = queryKnowledgeImageV5(image, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 5,
    textQuery: {
      mode: 'partial',
      rank: 'relevance',
      terms: [{ text: 'billing', phrase: false }],
    },
  });
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    4
  );
  const restored = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(history)
  );
  assert.deepEqual(restored.entries[0].plan, result.plan);
  assert.equal(restored.entries[0].plan.textQuery.mode, 'partial');
  verifyKnowledgeQueryHistoryV5(restored);
});

test('V5 query history rejects smuggled CBOR/object keys, __proto__ keys, and getter TOCTOU', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello'),
        meta: { tag: 'a' },
      },
    ],
  });
  const qRes = queryKnowledgeImageV5(image, 'FROM chunk WHERE meta.tag = "a"');
  const valid = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    qRes,
    0
  );

  // 1. Smuggled extra CBOR keys at top level, entry, filter, and __proto__
  const smuggledTop = decodeCanonicalCbor(
    serializeKnowledgeQueryHistoryV1(valid)
  );
  smuggledTop.extra = true;
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(smuggledTop)),
    /Malformed V5 query history/
  );

  const smuggledProto = decodeCanonicalCbor(
    serializeKnowledgeQueryHistoryV1(valid)
  );
  Object.defineProperty(smuggledProto, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
    writable: true,
  });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(smuggledProto)),
    /Malformed V5 query history/
  );

  const smuggledEntry = decodeCanonicalCbor(
    serializeKnowledgeQueryHistoryV1(valid)
  );
  smuggledEntry.entries[0].extra = 'smuggled';
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(smuggledEntry)),
    /Malformed V5 query history entry/
  );

  const smuggledFilter = decodeCanonicalCbor(
    serializeKnowledgeQueryHistoryV1(valid)
  );
  smuggledFilter.entries[0].plan.filters[0].extra = 1;
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(smuggledFilter)),
    /Malformed V5 query history filter/
  );

  // 2. In-memory extra keys rejected by verifyKnowledgeQueryHistoryV5
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...valid, extra: true }),
    /Malformed V5 query history/
  );

  // 3. Single-read getter snapshotting in appendKnowledgeQueryHistoryV5 prevents TOCTOU
  let reads = 0;
  const toctouResult = { ...qRes };
  Object.defineProperty(toctouResult, 'resultRoot', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? qRes.resultRoot : 'sha256-' + '0'.repeat(64);
    },
  });
  const appended = appendKnowledgeQueryHistoryV5(valid, toctouResult, 1);
  assert.equal(reads, 1);
  assert.equal(appended.entries[1].resultRoot, qRes.resultRoot);
  verifyKnowledgeQueryHistoryV5(appended);
});

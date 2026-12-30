import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
} from '../dist/index.js';

function makeQueryResult() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('query history hardening'),
        meta: { topic: 'security' },
      },
    ],
  });
  return queryKnowledgeImageV5(image, 'FROM chunk LIMIT 5');
}

test('deserializeKnowledgeQueryHistoryV1 rejects forged/detached Uint8Array and accepts cross-realm bytes', () => {
  const result = makeQueryResult();
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    100
  );
  const wire = serializeKnowledgeQueryHistoryV1(history);

  // Forged Uint8Array prototype must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(forged),
    /expected Uint8Array/i
  );

  // Detached Uint8Array must fail closed.
  const ab = wire.buffer.slice(0);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(detached),
    /expected Uint8Array/i
  );

  // Cross-realm Uint8Array must deserialize cleanly.
  const crossWire = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(wire),
  });
  assert.equal(crossWire instanceof Uint8Array, false);
  const decoded = deserializeKnowledgeQueryHistoryV1(crossWire);
  assert.equal(decoded.historyRoot, history.historyRoot);
});

test('serializeKnowledgeQueryHistoryV1 and appendKnowledgeQueryHistoryV5 snapshot once to block getter TOCTOU', () => {
  const result = makeQueryResult();
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    100
  );

  // Getter on history.entries attempting to swap after verify must only be read once.
  let entriesReads = 0;
  const toctouHistory = { ...history };
  Object.defineProperty(toctouHistory, 'entries', {
    enumerable: true,
    get() {
      entriesReads += 1;
      return entriesReads === 1 ? history.entries : [];
    },
  });
  const serialized = serializeKnowledgeQueryHistoryV1(toctouHistory);
  assert.equal(entriesReads, 1);
  assert.equal(
    deserializeKnowledgeQueryHistoryV1(serialized).entries.length,
    1
  );

  // Getter on result.plan attempting to flip limit after validation must only be read once.
  let limitReads = 0;
  const toctouPlan = { ...result.plan };
  Object.defineProperty(toctouPlan, 'limit', {
    enumerable: true,
    get() {
      limitReads += 1;
      return limitReads === 1 ? result.plan.limit : 999999;
    },
  });
  const appended = appendKnowledgeQueryHistoryV5(
    history,
    { ...result, plan: toctouPlan },
    200
  );
  assert.equal(limitReads, 1);
  assert.equal(appended.entries[1].plan.limit, result.plan.limit);
});

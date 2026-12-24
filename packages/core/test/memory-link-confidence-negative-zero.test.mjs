import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCortex,
  deserializeMemoryLog,
  linkMemories,
  memoryToClaimOps,
  mergeMemoryLogs,
  remember,
  serializeMemoryLog,
} from '../dist/index.js';

const encoder = new TextEncoder();
// JSON.stringify writes -0 as 0, so the literal is written by hand.
const logWithConfidence = (literal) =>
  encoder.encode(
    '{"version":1,"ops":[{"op":"link","ts":1,"actor":"a","from":"m1","to":"m2","relation":"supports","confidence":' +
      literal +
      '}]}'
  );

test('memory log normalizes a negative zero link confidence to a real zero', () => {
  const log = deserializeMemoryLog(logWithConfidence('-0'));
  assert.equal(Object.is(log.ops[0].confidence, 0), true);
});

test('memory log keeps real zero and in-range link confidences unchanged', () => {
  assert.equal(
    Object.is(
      deserializeMemoryLog(logWithConfidence('0')).ops[0].confidence,
      0
    ),
    true
  );
  assert.equal(
    deserializeMemoryLog(logWithConfidence('0.4')).ops[0].confidence,
    0.4
  );
  assert.equal(
    deserializeMemoryLog(logWithConfidence('-2')).ops[0].confidence,
    0
  );
  assert.equal(
    deserializeMemoryLog(logWithConfidence('7')).ops[0].confidence,
    1
  );
});

test('a null link confidence means no confidence, not zero', () => {
  let ts = 1;
  const first = remember(createCortex({ actor: 'ada', now: () => ts++ }), {
    kind: 'fact',
    text: 'Office is closed on Friday',
    confidence: null,
  });
  const second = remember(first.cortex, { kind: 'fact', text: 'Friday off' });
  const ids = [first.memory.id, second.memory.id];
  const link = (provenance) =>
    linkMemories(second.cortex, ...ids, 'supports', { ts: 3, ...provenance });

  const plain = link({});
  const withNull = link({ confidence: null });
  assert.deepEqual(withNull.link, plain.link);
  assert.deepEqual(withNull.op, plain.op);
  assert.throws(() => link({ confidence: '0.5' }), /confidence/);

  // A log stored as JSON by a tool that writes every field.
  const stored = JSON.parse(JSON.stringify(plain.cortex.log));
  stored.ops.at(-1).confidence = null;
  const opened = createCortex({ log: stored });
  assert.deepEqual(opened.memories, plain.cortex.memories);
  assert.equal(memoryToClaimOps(opened.memories[0]).length, 3);

  const reloaded = deserializeMemoryLog(serializeMemoryLog(stored));
  assert.equal(reloaded.ops.at(-1).confidence, undefined);
  const merged = createCortex({ log: mergeMemoryLogs(stored, reloaded) });
  assert.deepEqual(merged.memories[0].links, [plain.link]);
});

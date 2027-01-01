import assert from 'node:assert/strict';
import test from 'node:test';
import { deserializeMemoryLog } from '../dist/index.js';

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

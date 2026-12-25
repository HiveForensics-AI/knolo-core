import assert from 'node:assert/strict';
import test from 'node:test';
import { makeContextPatch } from '../dist/index.js';

const validHits = Array.from({ length: 8 }, (_, i) => ({
  blockId: i,
  score: 1,
  text: `Sentence number ${i} is clear and complete. Extra detail.`,
  source: `doc-${i}`,
}));

test('makeContextPatch rejects non-plain options and prototype-inherited budget', () => {
  for (const badOpts of [null, 'mini', 123, [], Object.create({ budget: 'mini' })]) {
    assert.throws(() => makeContextPatch(validHits, badOpts), TypeError);
  }
  const nullProtoOpts = Object.assign(Object.create(null), { budget: 'mini' });
  assert.equal(makeContextPatch(validHits, nullProtoOpts).snippets.length, 3);
});

test('makeContextPatch rejects non-array hits, sparse arrays, and malformed hit entries', () => {
  for (const badHits of [null, undefined, 'hit', {}]) {
    assert.throws(() => makeContextPatch(badHits), TypeError);
  }
  const sparse = new Array(2);
  sparse[1] = validHits[0];
  assert.throws(() => makeContextPatch(sparse), /sparse/i);
  assert.throws(() => makeContextPatch([null]), /string text/i);
  assert.throws(() => makeContextPatch([{ text: 42 }]), /string text/i);
  assert.throws(() => makeContextPatch([Object.create({ text: 'inherited' })]), /string text/i);
  assert.throws(() => makeContextPatch([{ text: 'ok', source: 123 }]), /source must be a string/i);
});

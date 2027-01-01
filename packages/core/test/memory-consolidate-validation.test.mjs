import assert from 'node:assert/strict';
import test from 'node:test';
import { consolidateMemories, createCortex, remember } from '../dist/index.js';

function makeSampleCortex() {
  const base = createCortex({ actor: 'alice', now: () => 1_000 });
  return remember(base, {
    kind: 'note',
    text: 'Alpha memory',
    labels: ['alpha'],
    namespace: 'project.alpha',
    importance: 0.2,
    confidence: 0.2,
  }).cortex;
}

test('consolidateMemories rejects non-object options and malformed memory sources', () => {
  const cortex = makeSampleCortex();
  assert.throws(() => consolidateMemories(null), /memories/i);
  assert.throws(() => consolidateMemories({ memories: 'not-an-array' }), /memories/i);
  assert.throws(() => consolidateMemories(cortex, null), /options/i);
  assert.throws(() => consolidateMemories(cortex, []), /options/i);
});

test('consolidateMemories rejects NaN, non-number, and out-of-range numeric filter thresholds', () => {
  const cortex = makeSampleCortex();

  for (const bad of [NaN, Infinity, -Infinity, -0.1, 1.1, '0.5', null]) {
    assert.throws(() => consolidateMemories(cortex, { minImportance: bad }), /minImportance/i);
    assert.throws(() => consolidateMemories(cortex, { minConfidence: bad }), /minConfidence/i);
  }
  for (const bad of [NaN, Infinity, -Infinity, -1, '10', null]) {
    assert.throws(() => consolidateMemories(cortex, { minAgeMs: bad }), /minAgeMs/i);
    assert.throws(() => consolidateMemories(cortex, { maxAgeMs: bad }), /maxAgeMs/i);
  }
  for (const bad of [NaN, Infinity, -Infinity, '1000', null]) {
    assert.throws(() => consolidateMemories(cortex, { now: bad }), /now/i);
  }
});

test('consolidateMemories rejects non-string filter fields and ignores inherited options', () => {
  const cortex = makeSampleCortex();
  assert.throws(() => consolidateMemories(cortex, { namespacePrefix: 123 }), /namespacePrefix/i);
  assert.throws(() => consolidateMemories(cortex, { kind: 123 }), /kind/i);
  assert.throws(() => consolidateMemories(cortex, { kind: ['note', 42] }), /kind/i);
  assert.throws(() => consolidateMemories(cortex, { namespace: 123 }), /namespace/i);

  const inherited = Object.create({ minImportance: 0.99, kind: 'task' });
  const docs = consolidateMemories(cortex, inherited);
  assert.equal(docs.length, 1);
  assert.equal(docs[0].text, 'Alpha memory');
});

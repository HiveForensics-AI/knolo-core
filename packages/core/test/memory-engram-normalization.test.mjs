import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryId,
  normalizeMemoryInput,
  normalizeMemoryTimestamp,
} from '../dist/index.js';

test('memory timestamps and ratios canonicalize -0 to +0', () => {
  const ts = normalizeMemoryTimestamp(-0);
  assert.equal(Object.is(ts, 0), true);
  assert.equal(Object.is(ts, -0), false);

  const engram = normalizeMemoryInput({
    kind: 'fact',
    text: 'zero check',
    ts: -0,
    importance: -0,
    confidence: -0,
  });
  assert.equal(Object.is(engram.ts, 0), true);
  assert.equal(Object.is(engram.importance, 0), true);
  assert.equal(Object.is(engram.confidence, 0), true);
});

test('normalizeMemoryInput rejects empty or whitespace-only actors and prototype-inherited inputs', () => {
  assert.throws(
    () => normalizeMemoryInput({ kind: 'fact', text: 'x', actor: '' }),
    /Memory actor must be a non-empty string/i,
  );
  assert.throws(
    () => normalizeMemoryInput({ kind: 'fact', text: 'x', actor: '   ' }),
    /Memory actor must be a non-empty string/i,
  );
  assert.throws(
    () => normalizeMemoryInput({ kind: 'fact', text: 'x' }, { actor: '   ' }),
    /Memory actor must be a non-empty string/i,
  );

  assert.throws(
    () => normalizeMemoryInput(Object.create({ kind: 'fact', text: 'x' })),
    /Memory input must be an object/i,
  );
  assert.throws(
    () => normalizeMemoryInput({ kind: 'fact', text: 'x' }, Object.create({ actor: 'alice' })),
    /Memory provenance must be an object/i,
  );
  assert.throws(
    () => createMemoryId(Object.create({ kind: 'fact', text: 'x', ts: 1, actor: 'a' })),
    /Memory id input must be an object/i,
  );
});

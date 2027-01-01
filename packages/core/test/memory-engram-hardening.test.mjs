import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryId, normalizeMemoryInput } from '../dist/index.js';

test('normalizeMemoryInput rejects non-string/non-array, sparse, and non-string-element labels cleanly', () => {
  for (const badLabels of [42, {}, true, new Set(['ops'])]) {
    assert.throws(
      () =>
        normalizeMemoryInput({
          kind: 'fact',
          text: 'WAL checkpoint completed',
          labels: badLabels,
        }),
      /Memory labels must be a string or an array of strings\./
    );
  }

  const sparse = new Array(2);
  sparse[0] = 'ops';
  for (const badArray of [sparse, ['ops', 123], [null]]) {
    assert.throws(
      () =>
        normalizeMemoryInput({
          kind: 'fact',
          text: 'WAL checkpoint completed',
          labels: badArray,
        }),
      /Memory labels must be strings\./
    );
  }

  const valid = normalizeMemoryInput({
    kind: 'fact',
    text: 'WAL checkpoint completed',
    labels: ['ops', 'sqlite'],
  });
  assert.deepEqual(valid.labels, ['ops', 'sqlite']);
});

test('createMemoryId rejects missing or whitespace-only kind, text, and actor instead of hashing empty strings', () => {
  assert.throws(
    () => createMemoryId({ ts: 0 }),
    /Memory kind must be a non-empty string\./
  );
  assert.throws(
    () => createMemoryId({ kind: '   ', text: 'ok', ts: 0, actor: 'agent' }),
    /Memory kind must be a non-empty string\./
  );
  assert.throws(
    () => createMemoryId({ kind: 'fact', text: '   ', ts: 0, actor: 'agent' }),
    /Memory text must be a non-empty string\./
  );
  assert.throws(
    () => createMemoryId({ kind: 'fact', text: 'ok', ts: 0, actor: '   ' }),
    /Memory actor must be a non-empty string\./
  );

  // Valid punctuation-only text remains supported and produces a deterministic id.
  const id = createMemoryId({ kind: 'fact', text: '!!!', ts: 0, actor: 'cortex' });
  assert.match(id, /^mem_[0-9a-f]{16}$/);
});

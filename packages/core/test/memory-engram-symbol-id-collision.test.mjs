import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  createCortex,
  createMemoryId,
  createMemoryLog,
  remember,
} from '../dist/index.js';

test('distinct emoji and punctuation-only texts produce distinct memory ids and survive remember/applyMemoryLog', () => {
  const provenance = { kind: 'note', ts: 1_000, actor: 'sam' };

  const idSmile = createMemoryId({ ...provenance, text: '😀' });
  const idRocket = createMemoryId({ ...provenance, text: '🚀' });
  const idQuestions = createMemoryId({ ...provenance, text: '???' });
  const idExclamations = createMemoryId({ ...provenance, text: '!!!' });

  const uniqueIds = new Set([idSmile, idRocket, idQuestions, idExclamations]);
  assert.equal(
    uniqueIds.size,
    4,
    'expected distinct symbol-only memory texts to generate unique ids'
  );

  // Use a fixed clock so all three memories share identical (kind, ts, actor).
  let cortex = createCortex({ actor: 'sam', now: () => 1_000 });
  const ops = [];
  for (const text of ['😀', '🚀', '???']) {
    const res = remember(cortex, { kind: 'note', text });
    cortex = res.cortex;
    ops.push(res.op);
  }

  assert.equal(cortex.memories.length, 3);
  assert.deepEqual(
    cortex.memories.map((m) => m.text).sort(),
    ['???', '😀', '🚀'].sort()
  );

  const replayed = applyMemoryLog({ ...createMemoryLog(), ops });
  assert.equal(replayed.length, 3);
  assert.deepEqual(
    replayed.map((m) => m.text).sort(),
    ['???', '😀', '🚀'].sort()
  );
  assert.equal(new Set(replayed.map((m) => m.id)).size, 3);
});

test('whitespace-only padding around symbol-only text deduplicates to the same memory id', () => {
  const base = createMemoryId({ kind: 'note', text: '😀', ts: 1_000, actor: 'sam' });
  const padded = createMemoryId({
    kind: 'note',
    text: '  😀  ',
    ts: 1_000,
    actor: 'sam',
  });
  const tabbed = createMemoryId({
    kind: 'note',
    text: '\t\n😀\r\n',
    ts: 1_000,
    actor: 'sam',
  });

  assert.equal(padded, base);
  assert.equal(tabbed, base);

  let cortex = createCortex({ actor: 'sam', now: () => 1_000 });
  cortex = remember(cortex, { kind: 'note', text: '😀' }).cortex;
  cortex = remember(cortex, { kind: 'note', text: '  😀  ' }).cortex;
  assert.equal(cortex.memories.length, 1);
  assert.equal(cortex.memories[0].id, base);
});

test('normal alphanumeric memory ids remain completely unchanged and disjoint from raw fallback prefix', () => {
  const helloPunct = createMemoryId({
    kind: 'note',
    text: 'Hello, world!',
    ts: 123,
    actor: 'sam',
  });
  const helloPlain = createMemoryId({
    kind: 'note',
    text: 'hello world',
    ts: 123,
    actor: 'sam',
  });
  assert.equal(helloPunct, helloPlain);
  assert.equal(helloPunct, 'mem_3029fa989e47ab9b');

  // 'raw:"😀"' normalizes to 'raw' (since normalize() strips ':' and '"'), so it
  // must never collide with the raw-fallback id generated for '😀'.
  const idEmoji = createMemoryId({ kind: 'note', text: '😀', ts: 123, actor: 'sam' });
  const idLiteralFallback = createMemoryId({
    kind: 'note',
    text: 'raw:"😀"',
    ts: 123,
    actor: 'sam',
  });
  const idRawWord = createMemoryId({ kind: 'note', text: 'raw', ts: 123, actor: 'sam' });

  assert.equal(idLiteralFallback, idRawWord);
  assert.notEqual(idEmoji, idLiteralFallback);
  assert.notEqual(idEmoji, idRawWord);
});

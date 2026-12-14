import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCortex,
  createMemoryId,
  deserializeMemoryLog,
  linkMemories,
  normalizeMemoryInput,
  normalizeMemoryTimestamp,
  remember,
} from '../dist/index.js';

const encoder = new TextEncoder();

function logBytes(ops) {
  return encoder.encode(JSON.stringify({ version: 1, ops }));
}

test('memory engrams reject non-string kind, text, actor and source', () => {
  for (const text of [{ a: 1 }, ['note'], 42, true]) {
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text }), /^Error: Memory text must be a string\.$/);
  }
  for (const kind of [{}, 7, ['fact']]) {
    assert.throws(() => normalizeMemoryInput({ kind, text: 'x' }), /^Error: Memory kind must be a string\.$/);
  }
  assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x', actor: {} }), /^Error: Memory actor must be a string\.$/);
  assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x' }, { actor: 5 }), /^Error: Memory actor must be a string\.$/);
  assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x', source: ['a.md'] }), /^Error: Memory source must be a string\.$/);
  assert.throws(() => createMemoryId({ kind: 'fact', text: { a: 1 }, ts: 1, actor: 'a' }), /^Error: Memory text must be a string\.$/);
  assert.throws(() => remember(createCortex({ now: () => 1 }), { kind: 'fact', text: { a: 1 } }), /^Error: Memory text must be a string\.$/);
});

test('memory timestamps must already be finite numbers', () => {
  for (const ts of ['12', '', true, [], new Date(0), {}, 12n, null]) {
    assert.throws(() => normalizeMemoryTimestamp(ts), /^Error: Memory timestamp must be a finite number\.$/);
  }
  for (const ts of ['12', true, new Date(0)]) {
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x', ts }), /^Error: Memory timestamp must be a finite number\.$/);
  }
  assert.throws(() => remember(createCortex({ now: () => '1000' }), { kind: 'fact', text: 'x' }), /^Error: Memory timestamp must be a finite number\.$/);
  const cortex = createCortex({ now: () => 1 });
  assert.throws(() => linkMemories(cortex, 'a', 'b', 'rel', { ts: '5' }), /^Error: Memory timestamp must be a finite number\.$/);
});

test('deserialized memory logs reject coerced fields', () => {
  assert.throws(
    () => deserializeMemoryLog(logBytes([{ op: 'remember', ts: '12', actor: 'a', memory: { kind: 'fact', text: 'x' } }])),
    /^Error: Memory timestamp must be a finite number\.$/
  );
  assert.throws(
    () => deserializeMemoryLog(logBytes([{ op: 'remember', ts: 12, actor: 'a', memory: { kind: 'fact', text: { a: 1 } } }])),
    /^Error: Memory text must be a string\.$/
  );
  assert.throws(
    () => deserializeMemoryLog(logBytes([{ op: 'forget', ts: null, actor: 'a', id: 'mem_1' }])),
    /^Error: Memory timestamp must be a finite number\.$/
  );
});

test('memory input must be an object', () => {
  for (const input of [null, undefined, 'fact', ['fact', 'x']]) {
    assert.throws(() => normalizeMemoryInput(input), /^Error: Memory input must be an object\.$/);
  }
});

test('valid memory inputs and missing fields behave as before', () => {
  const memory = normalizeMemoryInput({ kind: 'fact', text: 'x' });
  assert.equal(memory.id, 'mem_337d239aebeeb41f');
  assert.equal(memory.ts, 0);
  assert.equal(memory.actor, 'cortex');
  assert.equal(memory.source, undefined);
  assert.equal(normalizeMemoryInput({ kind: 'fact', text: 'x', ts: null, source: null }, { ts: 9, actor: 'p' }).ts, 9);
  assert.equal(normalizeMemoryInput({ kind: 'fact', text: 'x', ts: null, source: null }).source, undefined);
  assert.equal(normalizeMemoryInput({ kind: ' Fact ', text: ' x ', ts: -1.5, actor: ' a  b ', source: ' S ' }).actor, 'a b');
  assert.equal(normalizeMemoryTimestamp(-1.5), -1.5);
  assert.equal(normalizeMemoryTimestamp(0), 0);
  assert.throws(() => normalizeMemoryInput({ kind: '', text: 'x' }), /^Error: Memory kind must be a non-empty string\.$/);
  assert.throws(() => normalizeMemoryInput({ kind: 'fact' }), /^Error: Memory text must be a non-empty string\.$/);
  assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: '   ' }), /^Error: Memory text must be a non-empty string\.$/);
  for (const ts of [NaN, Infinity, -Infinity]) {
    assert.throws(() => normalizeMemoryTimestamp(ts), /^Error: Memory timestamp must be a finite number\.$/);
  }
  const replayed = deserializeMemoryLog(logBytes([{ op: 'remember', ts: 12, actor: 'a', memory: { kind: 'fact', text: 'x' } }]));
  assert.equal(replayed.ops[0].memory.ts, 12);
  assert.equal(replayed.ops[0].memory.actor, 'a');
});

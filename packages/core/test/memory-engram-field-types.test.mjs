import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  createCortex,
  createMemoryId,
  deserializeMemoryLog,
  forget,
  labelMemory,
  linkMemories,
  normalizeMemoryInput,
  normalizeMemoryNamespace,
  normalizeMemoryTimestamp,
  remember,
} from '../dist/index.js';

const encoder = new TextEncoder();

function logBytes(ops) {
  return encoder.encode(JSON.stringify({ version: 1, ops }));
}

// What main gives for the valid log in the last test: same ids, same replayed memories.
const REPLAY_ON_MAIN = {"a":"mem_45a2d9161cfa320e","b":"mem_e5f1c9d2b0707300","ops":["remember","remember","label","link","forget"],"memories":[{"version":1,"id":"mem_45a2d9161cfa320e","kind":"fact","text":"Alpha","labels":["team","urgent"],"namespace":"ops","source":"a md","importance":0.5,"confidence":0.9,"ts":1,"actor":"a","links":[{"version":1,"id":"mem_de15c01de04d9ef2","from":"mem_45a2d9161cfa320e","to":"mem_e5f1c9d2b0707300","relation":"supports","ts":4,"actor":"a","confidence":0.4}]}]};

test('memory engrams reject non-string kind, text, actor and source', () => {
  for (const text of [{ a: 1 }, ['note'], 42, true]) {
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text }), /^Error: Memory text must be a string\.$/);
  }
  for (const kind of [{}, 7, ['fact']]) {
    assert.throws(() => normalizeMemoryInput({ kind, text: 'x' }), /^Error: Memory kind or link relation must be a string\.$/);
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
  const normalized = normalizeMemoryInput({ kind: ' Fact ', text: ' x ', ts: -1.5, actor: ' a  b ', source: ' S ' });
  assert.deepEqual(
    { kind: normalized.kind, text: normalized.text, ts: normalized.ts, actor: normalized.actor, source: normalized.source },
    { kind: 'fact', text: 'x', ts: -1.5, actor: 'a b', source: 's' }
  );
  assert.equal(normalized.id, createMemoryId({ kind: 'fact', text: 'x', ts: -1.5, actor: 'a b' }));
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

test('namespace, ratios and provenance reject wrong types with a clear error', () => {
  for (const namespace of [{}, 5, ['ns'], true]) {
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x', namespace }), /^Error: Memory namespace must be a string\.$/);
    assert.throws(() => normalizeMemoryNamespace(namespace), /^Error: Memory namespace must be a string\.$/);
  }
  for (const namespace of [undefined, null, '', '  ']) assert.equal(normalizeMemoryNamespace(namespace), undefined);
  assert.equal(normalizeMemoryNamespace(' Team Notes '), 'team.notes');
  for (const importance of ['0.5', true, {}, [], NaN]) {
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x', importance }), /^Error: Memory importance must be a finite number\.$/);
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x', confidence: importance }), /^Error: Memory confidence must be a finite number\.$/);
  }
  assert.equal(normalizeMemoryInput({ kind: 'fact', text: 'x', importance: null }).importance, undefined);
  assert.equal(normalizeMemoryInput({ kind: 'fact', text: 'x', importance: 2, confidence: -1 }).importance, 1);
  for (const provenance of [null, 'p', 5, ['p']]) {
    assert.throws(() => normalizeMemoryInput({ kind: 'fact', text: 'x' }, provenance), /^Error: Memory provenance must be an object\.$/);
  }
  assert.equal(normalizeMemoryInput({ kind: 'fact', text: 'x' }, undefined).id, 'mem_337d239aebeeb41f');
  for (const input of [null, undefined, 'fact', ['fact']]) {
    assert.throws(() => createMemoryId(input), /^Error: Memory id input must be an object\.$/);
  }
  assert.throws(() => createMemoryId({ kind: {}, text: 'x', ts: 1, actor: 'a' }), /^Error: Memory kind or link relation must be a string\.$/);
  assert.throws(() => createMemoryId({ kind: 'fact', text: 'x', ts: '1', actor: 'a' }), /^Error: Memory timestamp must be a finite number\.$/);
  assert.throws(() => createMemoryId({ kind: 'fact', text: 'x', ts: 1, actor: 7 }), /^Error: Memory actor must be a string\.$/);
});

test('cortex writes reject wrong timestamps, actors and relations and leave the cortex unchanged', () => {
  const start = remember(createCortex({ now: () => 1 }), { kind: 'fact', text: 'x' }).cortex;
  const id = start.memories[0].id;
  const logBefore = JSON.stringify(start.log);
  const memoriesBefore = JSON.stringify(start.memories);
  const writes = [
    [() => forget(start, id, { ts: '5' }), /^Error: Memory timestamp must be a finite number\.$/],
    [() => forget(start, id, { actor: {} }), /^Error: Memory actor must be a string\.$/],
    [() => labelMemory(start, id, ['a'], { ts: true }), /^Error: Memory timestamp must be a finite number\.$/],
    [() => labelMemory(start, id, ['a'], { actor: ['p'] }), /^Error: Memory actor must be a string\.$/],
    [() => linkMemories(start, id, id, {}), /^Error: Memory kind or link relation must be a string\.$/],
    [() => linkMemories(start, id, id, 'rel', { actor: 5 }), /^Error: Memory actor must be a string\.$/],
    [() => remember(start, { kind: 'fact', text: 'y', namespace: {} }), /^Error: Memory namespace must be a string\.$/],
  ];
  for (const [write, error] of writes) {
    assert.throws(write, error);
    assert.equal(JSON.stringify(start.log), logBefore);
    assert.equal(JSON.stringify(start.memories), memoriesBefore);
  }
});

test('deserialized memory logs reject non-string actors, kinds and relations', () => {
  const cases = [
    [{ op: 'remember', ts: 1, actor: {}, memory: { kind: 'fact', text: 'x' } }, /^Error: Memory actor must be a string\.$/],
    [{ op: 'remember', ts: 1, actor: 'a', memory: { kind: {}, text: 'x' } }, /^Error: Memory kind or link relation must be a string\.$/],
    [{ op: 'link', ts: 1, actor: 'a', from: 'm1', to: 'm2', relation: { a: 1 } }, /^Error: Memory kind or link relation must be a string\.$/],
    [{ op: 'label', ts: 1, actor: 7, id: 'm1', labels: ['a'] }, /^Error: Memory actor must be a string\.$/],
  ];
  for (const [op, error] of cases) assert.throws(() => deserializeMemoryLog(logBytes([op])), error);
});

test('a valid log with every op type replays exactly as on main', () => {
  const ops = [
    { op: 'remember', ts: 1, actor: 'a', memory: { kind: 'fact', text: 'Alpha', labels: ['team'], namespace: 'Ops', source: 'a.md', importance: 0.5, confidence: 0.9 } },
    { op: 'remember', ts: 2, actor: 'b', memory: { kind: 'decision', text: 'Beta' } },
    { op: 'label', ts: 3, actor: 'a', id: 'MEMORY_A', labels: ['urgent'] },
    { op: 'link', ts: 4, actor: 'a', from: 'MEMORY_A', to: 'MEMORY_B', relation: 'Supports', confidence: 0.4 },
    { op: 'forget', ts: 5, actor: 'b', id: 'MEMORY_B' },
  ];
  const a = normalizeMemoryInput(ops[0].memory, { ts: 1, actor: 'a' }).id;
  const b = normalizeMemoryInput(ops[1].memory, { ts: 2, actor: 'b' }).id;
  const text = JSON.stringify({ version: 1, ops }).replaceAll('MEMORY_A', a).replaceAll('MEMORY_B', b);
  const log = deserializeMemoryLog(encoder.encode(text));
  const memories = applyMemoryLog(log);
  assert.deepEqual(
    { a, b, ops: log.ops.map((op) => op.op), memories: JSON.parse(JSON.stringify(memories)) },
    REPLAY_ON_MAIN
  );
});

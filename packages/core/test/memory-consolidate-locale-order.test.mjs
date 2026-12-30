import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, consolidateMemories } from '../dist/index.js';

const memory = (id, extra = {}) => ({
  version: 1,
  id,
  kind: 'note',
  text: `text of ${id}`,
  labels: [],
  ts: 5,
  actor: 'agent',
  links: [],
  ...extra,
});

const ids = (docs) => docs.map((doc) => doc.id);
const consolidate = (memories) => consolidateMemories(memories, { now: 100 });

test('consolidation orders non-ASCII ids by UTF-16 code units rather than locale collation', () => {
  // 'z' (U+007A) < '\u00e4' (U+00E4) in UTF-16 code units; en-US collation sorts '\u00e4' before 'z'.
  const memories = [memory('\u00e4'), memory('z')];
  assert.deepEqual(ids(consolidate(memories)), ['z', '\u00e4']);
  assert.deepEqual(ids(consolidate([...memories].reverse())), ['z', '\u00e4']);
});

test('consolidation breaks ties by UTF-16 code units (uppercase first), not locale collation', () => {
  // 'B' (U+0042) < 'a' (U+0061); en-US collation sorts 'a' before 'B'.
  const memories = [memory('a'), memory('B')];
  assert.deepEqual(ids(consolidate(memories)), ['B', 'a']);
  assert.deepEqual(ids(consolidate([...memories].reverse())), ['B', 'a']);
});

test('consolidation breaks ties by ASCII punctuation in UTF-16 code unit order', () => {
  // '1' (U+0031) < '_' (U+005F); en-US collation sorts '_' before digits.
  const memories = [memory('note_2'), memory('note1')];
  assert.deepEqual(ids(consolidate(memories)), ['note1', 'note_2']);
  assert.deepEqual(ids(consolidate([...memories].reverse())), ['note1', 'note_2']);
});

test('consolidation orders createMemoryId-style ids by UTF-16 code units', () => {
  // 'a' (U+0061) < 'b' (U+0062); da-DK collation sorts 'aa' as '\u00e5', after 'z'.
  const memories = [
    memory('mem_ab01000000000000'),
    memory('mem_aa02000000000000'),
  ];
  const expected = ['mem_aa02000000000000', 'mem_ab01000000000000'];
  assert.deepEqual(ids(consolidate(memories)), expected);
  assert.deepEqual(ids(consolidate([...memories].reverse())), expected);
});

test('a pack built from consolidated createMemoryId-style ids has identical bytes regardless of input order', async () => {
  const memories = [
    memory('mem_ab01000000000000'),
    memory('mem_aa02000000000000'),
  ];
  const packA = Buffer.from(await buildPack(consolidate(memories)));
  const packB = Buffer.from(await buildPack(consolidate([...memories].reverse())));
  assert.ok(packA.length > 0);
  assert.ok(packA.equals(packB), 'pack bytes should match regardless of input order');
});

test('consolidation resolves canonically equivalent ids deterministically and independently of input order', () => {
  // localeCompare() treats '\u00e9' and 'e\u0301' as equal (0), making sort output depend on input order.
  // UTF-16 code units always put 'e\u0301' (U+0065) before '\u00e9' (U+00E9).
  const memories = [memory('\u00e9'), memory('e\u0301')];
  const expected = ['e\u0301', '\u00e9'];
  assert.deepEqual(ids(consolidate(memories)), expected);
  assert.deepEqual(ids(consolidate([...memories].reverse())), expected);
});

test('consolidation still orders by timestamp before the id', () => {
  const docs = consolidate([memory('a', { ts: 9 }), memory('z', { ts: 2 })]);
  assert.deepEqual(ids(docs), ['z', 'a']);
});

test('consolidation order matches UTF-16 code units and does not depend on input order', () => {
  const memories = [
    memory('\u00e4'),
    memory('z'),
    memory('B'),
    memory('a'),
    memory('note_2'),
    memory('note1'),
    memory('\u00e9'),
    memory('e\u0301'),
  ];
  const expected = ['B', 'a', 'e\u0301', 'note1', 'note_2', 'z', '\u00e4', '\u00e9'];
  const forward = consolidate(memories);
  const reversed = consolidate([...memories].reverse());
  assert.deepEqual(ids(forward), expected);
  assert.deepEqual(reversed, forward);
});

test('consolidation still applies multi-value kind and namespace filters deterministically', () => {
  const memories = [
    memory('b', { kind: 'Note', namespace: 'Other.Docs' }),
    memory('a', { kind: 'Fact', namespace: 'Team.Docs' }),
    memory('c', { kind: 'Fact', namespace: 'Excluded' }),
    memory('d', { kind: 'Decision', namespace: 'Team.Docs' }),
  ];
  const docs = consolidateMemories(memories, {
    now: 100,
    kind: ['note', 'fact', 'Fact'],
    namespace: ['other', 'team'],
  });
  assert.deepEqual(ids(docs), ['a', 'b']);
});

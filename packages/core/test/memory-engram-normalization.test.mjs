import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  consolidateMemories,
  createCortex,
  createMemoryId,
  deserializeMemoryLog,
  linkMemories,
  mountPack,
  normalizeMemoryInput,
  normalizeMemoryTimestamp,
  query,
  recall,
  remember,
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

test('memory keeps Hangul syllables whole in labels, kinds, namespaces and sources', async () => {
  const input = {
    kind: '메모',
    text: '회의는 화요일입니다',
    labels: ['회의'],
    namespace: '팀/알파',
    source: '회의록',
    ts: 1,
    actor: 'app',
  };
  const { cortex, memory } = remember(createCortex(), input);
  assert.equal(memory.kind, '메모');
  assert.deepEqual(memory.labels, ['회의']);
  assert.equal(memory.namespace, '팀.알파');
  assert.equal(memory.source, '회의록');
  assert.equal(
    linkMemories(cortex, memory.id, memory.id, '참고').link.relation,
    '참고'
  );

  const docs = consolidateMemories(cortex);
  assert.equal(docs[0].namespace, 'memory.메모');
  assert.equal(docs[0].heading, '메모: 회의');
  const pack = await mountPack({ src: await buildPack(docs) });
  assert.equal(query(pack, '화요일입니다')[0].namespace, 'memory.메모');

  // Ids stay the same, and a log with split syllables still replays and matches.
  assert.equal(memory.id, 'mem_8e6aba4da4ebd8bc');
  const split = JSON.stringify(cortex.log).normalize('NFD');
  const log = deserializeMemoryLog(new TextEncoder().encode(split));
  const [replayed] = createCortex({ log }).memories;
  assert.equal(replayed.id, memory.id);
  assert.deepEqual(replayed.labels, ['회의']);
  for (const form of ['NFC', 'NFD']) {
    const filter = {
      kind: '메모'.normalize(form),
      labels: '회의'.normalize(form),
      namespace: '팀'.normalize(form),
    };
    assert.equal(recall(createCortex({ log }), '', filter).length, 1, form);
  }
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

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import {
  askCortex,
  CORTEX_DEFAULT_POLICY,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { mountCortexImage, retrieveHits } from '../dist/cortex/retrieve.js';
import { sha256Hex } from '../dist/utils/sha256.js';

const encoder = new TextEncoder();

test('V4 mountCortexImage populates ids lazily, supports full ReadonlyMap API, and caches hydrated hits', async () => {
  const bytes = await buildPack([
    { id: 'alpha.md', text: 'Turbine pressure valve nominal in sector one.' },
    { id: '', text: 'Unnamed block with empty source id.' },
    { id: 'gamma.md', text: 'Secondary coolant pump reading steady.' },
  ]);
  const mounted = mountCortexImage(bytes);

  assert.equal(mounted.ids.size, 3);
  assert.deepEqual([...mounted.ids], ['block:0', 'block:1', 'block:2']);
  assert.equal(mounted.byId.size, 3);
  assert.equal(mounted.byId.has('block:0'), true);
  assert.equal(mounted.byId.has('block:99'), false);
  assert.equal(mounted.byId.get('block:99'), undefined);
  assert.deepEqual([...mounted.byId.keys()], ['block:0', 'block:1', 'block:2']);

  const first = mounted.byId.get('block:0');
  assert.ok(first);
  assert.equal(first.id, 'block:0');
  assert.equal(first.score, 0);
  assert.equal(first.source, 'alpha.md');
  assert.equal(first.excerpt, 'Turbine pressure valve nominal in sector one.');
  assert.equal(
    first.sourceDigest,
    `sha256-${sha256Hex(encoder.encode('alpha.md\nTurbine pressure valve nominal in sector one.'))}`
  );
  // Cached on repeat lookup
  assert.strictEqual(mounted.byId.get('block:0'), first);

  // Empty source is omitted from RetrievedHit
  const unnamed = mounted.byId.get('block:1');
  assert.ok(unnamed);
  assert.equal(Object.prototype.hasOwnProperty.call(unnamed, 'source'), false);

  // Full ReadonlyMap iteration methods
  const viaEntries = [...mounted.byId.entries()];
  const viaIterator = [...mounted.byId];
  const viaValues = [...mounted.byId.values()];
  const viaForEach = [];
  mounted.byId.forEach((value, key, map) => {
    assert.strictEqual(map, mounted.byId);
    viaForEach.push([key, value]);
  });
  assert.deepEqual(viaEntries, viaIterator);
  assert.deepEqual(viaEntries, viaForEach);
  assert.deepEqual(
    viaValues.map((h) => h.id),
    ['block:0', 'block:1', 'block:2']
  );

  // retrieveHits returns fresh hit objects with non-zero scores without mutating cached score: 0
  const policy = { ...CORTEX_DEFAULT_POLICY, maxCandidatesPerRound: 5 };
  const r1 = await retrieveHits(mounted, policy, 'turbine pressure valve', undefined);
  const r2 = await retrieveHits(mounted, policy, 'turbine pressure valve', undefined);
  assert.ok(r1.hits.length > 0);
  assert.deepEqual(r1.hits, r2.hits);
  assert.equal(mounted.byId.get('block:0').score, 0);
  assert.notStrictEqual(r1.hits[0], mounted.byId.get(r1.hits[0].id));
});

test('V5 mountCortexImage and retrieveHits hydrate lazily with O(1) lookup and verifyCortexAnswer passes', async () => {
  const objects = [];
  for (let i = 0; i < 60; i++) {
    const text =
      i === 42
        ? 'Primary reactor valve calibration confirmed at 42 bar.'
        : `Routine log entry number ${i} with nominal status.`;
    objects.push({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: i % 2 === 0 ? { source: `doc-${i}.md` } : {},
    });
  }
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects,
  });
  const mounted = mountCortexImage(image.bytes);

  assert.equal(mounted.ids.size, 60);
  assert.equal(mounted.byId.size, 60);
  const targetObj = mounted.v5.objects.find((o) => o.meta?.source === 'doc-42.md');
  assert.ok(targetObj);
  assert.equal(mounted.byId.has(targetObj.id), true);

  const policy = { ...CORTEX_DEFAULT_POLICY, maxCandidatesPerRound: 10 };
  const r1 = await retrieveHits(mounted, policy, 'reactor valve calibration', undefined);
  const r2 = await retrieveHits(mounted, policy, 'reactor valve calibration', undefined);
  assert.equal(r1.hits.length, 1);
  assert.equal(r1.hits[0].id, targetObj.id);
  assert.equal(r1.hits[0].source, 'doc-42.md');
  assert.equal(r1.hits[0].score, 1);
  assert.equal(r1.hits[0].sourceDigest, `sha256-${sha256Hex(targetObj.bytes)}`);
  assert.deepEqual(r1.hits, r2.hits);
  assert.equal(mounted.byId.get(targetObj.id).score, 0);

  // Full end-to-end session + verifyCortexAnswer + trace root determinism
  const question = 'reactor valve calibration';
  const sessionA = await createCortexSession({ image: image.bytes, policy });
  const sessionB = await createCortexSession({ image: image.bytes, policy });
  const traceA = await askCortex(sessionA, { question, mode: 'find_relevant' });
  const traceB = await askCortex(sessionB, { question, mode: 'find_relevant' });
  assert.equal(traceA.traceRoot, traceB.traceRoot);
  assert.equal(traceA.selectedEvidence[0].id, targetObj.id);
  const verification = await verifyCortexAnswer({
    image: image.bytes,
    question,
    result: traceA,
  });
  assert.equal(verification.ok, true, JSON.stringify(verification));
});

test('V4 end-to-end askCortex + verifyCortexAnswer succeeds with lazy hydration', async () => {
  const bytes = await buildPack([
    { id: 'manual.md', text: 'Hydraulic bypass valve opens at 120 psi.' },
    { id: 'notes.md', text: 'Routine inspection scheduled for Tuesday.' },
  ]);
  const policy = { ...CORTEX_DEFAULT_POLICY, maxCandidatesPerRound: 5 };
  const question = 'hydraulic bypass valve';
  const session = await createCortexSession({ image: bytes, policy });
  const trace = await askCortex(session, { question, mode: 'find_relevant' });
  assert.equal(trace.selectedEvidence[0].id, 'block:0');
  const verification = await verifyCortexAnswer({
    image: bytes,
    question,
    result: trace,
  });
  assert.equal(verification.ok, true, JSON.stringify(verification));
});

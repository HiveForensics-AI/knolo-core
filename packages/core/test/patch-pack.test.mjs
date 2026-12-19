import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPatchPack,
  createPatchPack,
  deserializePatchPack,
  mergePatchPacks,
  mountPack,
  serializePatchPack,
} from '../dist/index.js';

test('patch packs serialize, merge, and replay deterministically', async () => {
  const base = await mountPack({
    src: await (await import('../dist/index.js')).buildPack([
      { id: 'base', text: 'old knowledge', heading: 'Old' },
      { id: 'remove', text: 'remove this' },
    ]),
  });
  const a = createPatchPack(base, [{
    op: 'upsert', id: 'base', ts: 2, actor: 'agent-a',
    doc: { id: 'base', text: 'new knowledge', heading: 'New' },
  }]);
  const b = createPatchPack(base, [{
    op: 'remove', id: 'remove', ts: 3, actor: 'agent-b',
  }, {
    op: 'upsert', id: 'added', ts: 4, actor: 'agent-b',
    doc: { id: 'added', text: 'delta knowledge', namespace: 'updates' },
  }]);
  const merged = mergePatchPacks(a, b);
  const bytes1 = serializePatchPack(merged);
  const bytes2 = serializePatchPack(deserializePatchPack(bytes1));
  assert.deepEqual([...bytes1], [...bytes2]);

  const live = await applyPatchPack(base, deserializePatchPack(bytes1));
  assert.deepEqual(live.query('new', { queryExpansion: { enabled: false } }).map(h => h.source), ['base']);
  assert.deepEqual(live.query('delta', { queryExpansion: { enabled: false } }).map(h => h.source), ['added']);
  assert.equal(live.query('remove', { queryExpansion: { enabled: false } }).length, 0);
});

test('replayed patches retain authors and timestamps when edited and merged again', async () => {
  const { buildPack } = await import('../dist/index.js');
  const base = await mountPack({ src: await buildPack([{ id: 'note', text: 'start' }]) });
  const original = createPatchPack(base, [
    { op: 'upsert', id: 'note', ts: 10, actor: 'editor', doc: { id: 'note', text: 'draft' } },
    { op: 'remove', id: 'absent', ts: 20, actor: 'reviewer' },
  ]);
  const live = await applyPatchPack(base, original);
  assert.deepEqual(await live.serializePatchPack(), serializePatchPack(original));
  await live.updateDocument({ id: 'note', text: 'final', heading: 'Approved', namespace: 'archive' });
  const saved = deserializePatchPack(await live.serializePatchPack());
  assert.deepEqual(saved.ops.slice(0, 2), original.ops);
  assert.ok(saved.ops[2].ts > 20);
  assert.equal(saved.ops[2].actor, 'live-pack');
  for (const merged of [mergePatchPacks(original, saved), mergePatchPacks(saved, original)]) {
    const replayed = await applyPatchPack(base, merged);
    const snapshot = await mountPack({ src: await replayed.serialize() });
    assert.deepEqual(snapshot.blocks, ['final']);
    assert.deepEqual(snapshot.headings, ['Approved']);
    assert.deepEqual(snapshot.namespaces, ['archive']);
  }
});

test('edits advance large imported timestamps or leave the overlay intact', async () => {
  const { buildPack } = await import('../dist/index.js');
  const base = await mountPack({ src: await buildPack([{ id: 'note', text: 'start' }]) });
  const imported = (ts) => createPatchPack(base, [
    { op: 'upsert', id: 'note', ts, actor: 'writer', doc: { id: 'note', text: 'draft' } },
  ]);
  const live = await applyPatchPack(base, imported(2 ** 53));
  await live.updateDocument({ id: 'note', text: 'final' });
  const saved = deserializePatchPack(await live.serializePatchPack());
  assert.ok(saved.ops[1].ts > saved.ops[0].ts);
  assert.equal(saved.ops[1].doc.text, 'final');

  const last = imported(Number.MAX_VALUE);
  const full = await applyPatchPack(base, last);
  await assert.rejects(full.removeDocument('note'), /timestamp/i);
  assert.equal(full.query('draft')[0].text, 'draft');
  assert.deepEqual(await full.serializePatchPack(), serializePatchPack(last));
});

test('an exported removal still suppresses an older upsert for an absent id', async () => {
  const { buildPack } = await import('../dist/index.js');
  const base = await mountPack({ src: await buildPack([{ id: 'base', text: 'seed' }]) });
  const removal = createPatchPack(base, [
    { op: 'remove', id: 'note', ts: 20, actor: 'reviewer' },
  ]);
  const older = createPatchPack(base, [
    { op: 'upsert', id: 'note', ts: 10, actor: 'editor', doc: { id: 'note', text: 'draft' } },
  ]);
  const live = await applyPatchPack(base, removal);
  const saved = deserializePatchPack(await live.serializePatchPack());
  const merged = await applyPatchPack(base, mergePatchPacks(older, saved));
  assert.deepEqual(merged.query('draft'), []);
  await assert.rejects(live.removeDocument('note'), /unknown id/i);
});

test('LivePack exports its append-only mutations and rejects another base', async () => {
  const { buildPack, createLivePack } = await import('../dist/index.js');
  const base = await mountPack({ src: await buildPack([{ id: 'one', text: 'one' }]) });
  const live = await createLivePack(base, [], { actor: 'test' });
  await live.addDocument({ id: 'two', text: 'two' });
  await live.updateDocument({ id: 'two', text: 'two revised' });
  const patch = deserializePatchPack(await live.serializePatchPack());
  assert.equal(patch.ops.length, 2);
  assert.equal(patch.ops[1].op, 'upsert');
  assert.equal(patch.ops[1].doc.text, 'two revised');

  const other = await mountPack({ src: await buildPack([{ id: 'other', text: 'other' }]) });
  await assert.rejects(applyPatchPack(other, patch), /fingerprint mismatch/i);
});

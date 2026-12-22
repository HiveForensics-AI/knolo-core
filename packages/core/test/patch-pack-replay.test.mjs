import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPatchPack,
  buildPack,
  createLivePack,
  createPatchPack,
  deserializePatchPack,
  mergePatchPacks,
  mountPack,
  serializePatchPack,
} from '../dist/index.js';

async function mount(docs = []) {
  return mountPack({ src: await buildPack(docs) });
}

function edit(id, text, ts, actor = 'writer') {
  return { op: 'upsert', id, ts, actor, doc: { id, text } };
}

function remove(id, ts, actor = 'editor') {
  return { op: 'remove', id, ts, actor };
}

async function forward(base, patch) {
  return deserializePatchPack(
    await (await applyPatchPack(base, patch)).serializePatchPack()
  );
}

test('forwarding a removal does not revive an older edit on another client', async () => {
  for (const docs of [[], [{ id: 'draft', text: 'initial note' }]]) {
    const base = await mount(docs);
    const deletion = createPatchPack(base, [
      remove('draft', 20),
      remove('draft', 21),
    ]);
    const older = createPatchPack(base, [edit('draft', 'obsolete', 10)]);
    const relayed = await forward(base, deletion);
    for (const merged of [
      mergePatchPacks(older, relayed),
      mergePatchPacks(relayed, older),
    ]) {
      const receiver = await applyPatchPack(base, merged);
      assert.deepEqual(receiver.query('obsolete'), []);
      assert.deepEqual(
        (await mountPack({ src: await receiver.serialize() })).blocks,
        []
      );
    }
    assert.deepEqual(relayed, deletion);
  }
});

test('a round trip keeps actor tie-breaks, repeated operations and full replacement fields', async () => {
  const base = await mount();
  const latest = edit('n', 'authoritative', 5, 'zoe');
  Object.assign(latest.doc, { heading: 'Current', namespace: 'notes' });
  const patch = createPatchPack(base, [latest, remove('n', 1), latest]);
  const expected = serializePatchPack(patch);
  const live = await applyPatchPack(base, patch);
  patch.ops.at(-1).doc.text = 'altered after replay';
  const exported = await live.serializePatchPack();
  assert.deepEqual(exported, expected);
  const peer = createPatchPack(base, [edit('n', 'superseded', 5, 'amy')]);
  const merged = mergePatchPacks(deserializePatchPack(exported), peer);
  const receiver = await applyPatchPack(base, merged);
  assert.equal(
    receiver.query('authoritative', { namespace: 'notes' })[0].source,
    'n'
  );
  assert.deepEqual(receiver.query('superseded'), []);
  assert.deepEqual(await receiver.serialize(), await live.serialize());
});

test('local writes follow imported timestamps through a second merge and replay', async () => {
  const base = await mount([{ id: 'old', text: 'retired' }]);
  const initial = edit('n', 'first', 1700000000000, 'original-author');
  initial.doc.heading = 'Preserved heading';
  const imported = createPatchPack(base, [
    initial,
    remove('old', initial.ts + 2),
  ]);
  const live = await applyPatchPack(base, imported);
  await assert.rejects(live.removeDocument('old'), /unknown id/);
  await live.updateDocument({ id: 'n', text: 'revised' });
  await live.addDocument({ id: 'added', text: 'new text' });
  await live.removeDocument('added');
  const forwarded = deserializePatchPack(await live.serializePatchPack());
  assert.deepEqual(forwarded.ops.slice(0, 2), imported.ops);
  assert.deepEqual(
    forwarded.ops.slice(2).map((op) => [op.actor, op.ts]),
    [
      ['live-pack', initial.ts + 3],
      ['live-pack', initial.ts + 4],
      ['live-pack', initial.ts + 5],
    ]
  );
  const stale = createPatchPack(base, [
    edit('n', 'intermediate', initial.ts + 1),
  ]);
  const receiver = await applyPatchPack(
    base,
    mergePatchPacks(stale, forwarded)
  );
  assert.deepEqual(await receiver.serialize(), await live.serialize());
  const mounted = await mountPack({ src: await receiver.serialize() });
  assert.deepEqual(mounted.blocks, ['revised']);
  assert.deepEqual(mounted.headings, ['Preserved heading']);
});

test('finite timestamps beyond integer precision still allow strictly later local writes', async () => {
  const base = await mount();
  for (const ts of [-7, 4.5, Number.MAX_SAFE_INTEGER, 2 ** 54]) {
    const live = await applyPatchPack(
      base,
      createPatchPack(base, [edit('n', 'first', ts)])
    );
    await live.updateDocument({ id: 'n', text: 'second' });
    await live.updateDocument({ id: 'n', text: 'third' });
    const patch = deserializePatchPack(await live.serializePatchPack());
    const times = patch.ops.map((op) => op.ts);
    assert.ok(times[0] === ts && times[1] > ts && times[2] > times[1]);
    assert.deepEqual(
      await (await applyPatchPack(base, patch)).serialize(),
      await live.serialize()
    );
  }
});

test('an exhausted clock permits forwarding but rejects new edits atomically', async () => {
  const base = await mount();
  const patch = createPatchPack(base, [
    edit('n', 'unchanged', Number.MAX_VALUE),
  ]);
  const live = await applyPatchPack(base, patch);
  const before = await live.serialize();
  await assert.rejects(
    live.addDocument({ id: 'added', text: 'new' }),
    /timestamp/
  );
  await assert.rejects(
    live.updateDocument({ id: 'n', text: 'changed' }),
    /timestamp/
  );
  await assert.rejects(live.removeDocument('n'), /timestamp/);
  assert.deepEqual(await live.serialize(), before);
  assert.deepEqual(await live.serializePatchPack(), serializePatchPack(patch));
});

test('empty patches keep normal local clocks and invalid deletions still fail', async () => {
  const base = await mount();
  const patch = createPatchPack(base);
  const live = await applyPatchPack(base, patch);
  await assert.rejects(live.removeDocument('missing'), /unknown id/);
  await assert.rejects(
    applyPatchPack(base, { ...patch, ops: [remove(' ', 6)] }),
    /id/
  );
  await live.addDocument({ id: 'note', text: 'new note' });
  const local = await createLivePack(base, [{ id: 'note', text: 'new note' }]);
  assert.deepEqual(
    await live.serializePatchPack(),
    await local.serializePatchPack()
  );
});

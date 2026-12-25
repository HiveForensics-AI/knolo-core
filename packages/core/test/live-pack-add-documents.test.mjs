import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPatchPack,
  buildPack,
  createLivePack,
  createPatchPack,
  mountPack,
} from '../dist/index.js';

const DOCS = Array.from({ length: 6 }, (_, i) => ({
  id: `d${i}`,
  text: `base text ${i}`,
}));

async function mountBase() {
  return mountPack({
    src: await buildPack(DOCS, { graph: { enabled: true } }),
  });
}

// Every rebuild of the merged pack reads the agents of the base pack once.
function countRebuilds(base) {
  const counter = { rebuilds: 0 };
  Object.defineProperty(base.meta, 'agents', {
    configurable: true,
    get() {
      counter.rebuilds += 1;
      return undefined;
    },
  });
  return counter;
}

const CHANGES = [
  { id: 'new', text: 'added note with a link to [[d2]]', namespace: 'notes' },
  { id: 'd1', text: 'replaced base note', heading: 'Replaced' },
  { id: 'd3', text: 'restored note' },
  { id: 'new', text: 'added note, second version' },
];

test('addDocuments gives the same pack and patch as single calls, with one rebuild', async () => {
  const base = await mountBase();
  const single = await createLivePack(base);
  await single.removeDocument('d3');
  for (const doc of CHANGES) await single.addDocument(doc);

  const batch = await createLivePack(base);
  await batch.removeDocument('d3');
  const counter = countRebuilds(base);
  assert.equal(await batch.addDocuments(CHANGES), batch);
  assert.equal(counter.rebuilds, 1);

  assert.deepEqual(await batch.serialize(), await single.serialize());
  assert.deepEqual(
    await batch.serializePatchPack(),
    await single.serializePatchPack()
  );
  assert.deepEqual(batch.query('note'), single.query('note'));
});

test('createLivePack rebuilds once for all its docs, and not at all without docs', async () => {
  const base = await mountBase();
  const single = await createLivePack(base);
  for (const doc of CHANGES) await single.addDocument(doc);

  const counter = countRebuilds(base);
  const seeded = await createLivePack(base, CHANGES);
  assert.equal(counter.rebuilds, 1);
  const empty = await createLivePack(base, []);
  await empty.addDocuments([]);
  assert.equal(counter.rebuilds, 1);

  assert.deepEqual(await seeded.serialize(), await single.serialize());
  assert.deepEqual(
    await seeded.serializePatchPack(),
    await single.serializePatchPack()
  );
  assert.equal(empty.query('base').length, DOCS.length);
});

test('addDocuments applies nothing when one doc is invalid', async () => {
  const live = await createLivePack(await mountBase());
  const before = [await live.serialize(), await live.serializePatchPack()];
  const sparse = [{ id: 'a', text: 'valid' }];
  sparse.length = 2;

  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();

  await assert.rejects(live.addDocuments({ length: 0 }), /must be an array/);
  await assert.rejects(live.addDocuments(proxy), /must be an array/);
  await assert.rejects(live.addDocuments(sparse), /must not be sparse/);
  await assert.rejects(
    live.addDocuments([{ id: 'a', text: 'valid' }, { text: 'no id' }]),
    /id/
  );
  assert.deepEqual(
    [await live.serialize(), await live.serializePatchPack()],
    before
  );
});

test('addDocuments keeps its place between other mutations', async () => {
  const live = await createLivePack(await mountBase());
  const docs = [{ id: 'x', text: 'first version' }];
  const work = [
    live.addDocument({ id: 'x', text: 'older version' }),
    live.addDocuments(docs),
    live.updateDocument({ id: 'x', heading: 'Kept text' }),
  ];
  docs[0].text = 'edited after the call';
  docs.push({ id: 'late', text: 'edited after the call' });
  await Promise.all(work);

  const mounted = await mountPack({ src: await live.serialize() });
  const at = mounted.docIds.indexOf('x');
  assert.equal(mounted.blocks[at], 'first version');
  assert.equal(mounted.headings[at], 'Kept text');
  assert.equal(mounted.docIds.includes('late'), false);
});

test('addDocuments applies nothing when the patch stream has no later timestamp', async () => {
  const base = await mountBase();
  // One more timestamp fits after this one, but not two.
  const ts = Number.MAX_VALUE * (1 - Number.EPSILON);
  const op = { op: 'upsert', id: 'p', doc: { id: 'p', text: 'peer' }, ts, actor: 'peer' };
  const live = await applyPatchPack(base, createPatchPack(base, [op]));
  const before = [await live.serialize(), await live.serializePatchPack()];
  await assert.rejects(live.addDocuments(CHANGES), /later finite timestamp/);
  assert.deepEqual(
    [await live.serialize(), await live.serializePatchPack()],
    before
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LivePack,
  applyPatchPack,
  buildPack,
  createLivePack,
  mountPack,
  deserializePatchPack,
  query,
} from '../dist/index.js';

function stableHits(hits) {
  return hits.map(({ source, text, namespace }) => ({
    source,
    text,
    namespace,
  }));
}

function buildDocsSnapshot(pack, docId) {
  const index = pack.docIds?.findIndex((id) => id === docId) ?? -1;
  if (index < 0) {
    throw new Error(`Doc id not found in mounted pack: ${docId}`);
  }
  return {
    text: pack.blocks[index],
    heading: pack.headings?.[index] ?? null,
    namespace: pack.namespaces?.[index] ?? null,
  };
}

async function buildFixture() {
  const base = await mountPack({
    src: await buildPack([
      {
        id: 'b',
        heading: 'Base B',
        namespace: 'base',
        text: 'alpha same',
      },
      {
        id: 'shared',
        heading: 'Base Shared',
        namespace: 'base',
        text: 'alpha same',
      },
      {
        id: 'base-update',
        heading: 'Base Heading',
        namespace: 'base',
        text: 'base note',
      },
      {
        id: 'remove-me',
        heading: 'Remove Heading',
        namespace: 'base',
        text: 'obsolete unique',
      },
    ]),
  });

  const live = await createLivePack(base, [
    {
      id: 'a',
      heading: 'Live A',
      namespace: 'live',
      text: 'newterm aaabbc',
    },
    {
      id: 'z',
      heading: 'Live Z',
      namespace: 'live',
      text: 'newterm aabaad',
    },
    {
      id: 'shared',
      heading: 'Live Shared',
      namespace: 'live',
      text: 'alpha same',
    },
  ]);

  await live.addDocument({
    id: 'added',
    heading: 'Added',
    namespace: 'live',
    text: 'fresh term gamma',
  });
  await live.updateDocument({
    id: 'base-update',
    text: 'updated note',
  });
  await live.removeDocument('remove-me');
  await live.addDocument({
    id: 'remove-me',
    heading: 'Readded Heading',
    namespace: 'live',
    text: 'restored unique',
  });

  const bytes1 = await live.serialize();
  const bytes2 = await live.serialize();
  return { live, bytes1, bytes2 };
}

test('lifecycle probe', async () => {
  const { live, bytes1, bytes2 } = await buildFixture();

  assert.deepEqual(stableHits(live.query('newterm', { topK: 5 })), [
    { source: 'a', text: 'newterm aaabbc', namespace: 'live' },
    { source: 'z', text: 'newterm aabaad', namespace: 'live' },
  ]);
  assert.deepEqual(stableHits(live.query('fresh', { topK: 5 })), [
    { source: 'added', text: 'fresh term gamma', namespace: 'live' },
  ]);
  assert.deepEqual(stableHits(live.query('updated', { topK: 5 })), [
    { source: 'base-update', text: 'updated note', namespace: 'base' },
  ]);
  assert.deepEqual(stableHits(live.query('restored', { topK: 5 })), [
    { source: 'remove-me', text: 'restored unique', namespace: 'live' },
  ]);

  assert.equal(Buffer.compare(Buffer.from(bytes1), Buffer.from(bytes2)), 0);
});

test('roundtrip probe', async () => {
  const { bytes1 } = await buildFixture();
  const roundTrip = await mountPack({ src: bytes1 });
  const roundTripOpts = { topK: 5, queryExpansion: { enabled: false } };
  assert.deepEqual(stableHits(query(roundTrip, 'newterm', roundTripOpts)), [
    { source: 'a', text: 'newterm aaabbc', namespace: 'live' },
    { source: 'z', text: 'newterm aabaad', namespace: 'live' },
  ]);
  assert.deepEqual(stableHits(query(roundTrip, 'fresh', roundTripOpts)), [
    { source: 'added', text: 'fresh term gamma', namespace: 'live' },
  ]);
  assert.deepEqual(stableHits(query(roundTrip, 'updated', roundTripOpts)), [
    { source: 'base-update', text: 'updated note', namespace: 'base' },
  ]);
  assert.deepEqual(stableHits(query(roundTrip, 'restored', roundTripOpts)), [
    { source: 'remove-me', text: 'restored unique', namespace: 'live' },
  ]);

  assert.deepEqual(buildDocsSnapshot(roundTrip, 'base-update'), {
    text: 'updated note',
    heading: 'Base Heading',
    namespace: 'base',
  });
  assert.deepEqual(buildDocsSnapshot(roundTrip, 'remove-me'), {
    text: 'restored unique',
    heading: 'Readded Heading',
    namespace: 'live',
  });
  assert.equal(roundTrip.docIds?.filter((id) => id === 'shared').length, 1);
  assert.equal(
    roundTrip.namespaces?.[
      roundTrip.docIds?.findIndex((id) => id === 'shared') ?? -1
    ],
    'live'
  );
});

test('merged corpus probe', async () => {
  const base = await mountPack({
    src: await buildPack([
      { id: 'base-short', text: 'alpha' },
      ...Array.from({ length: 40 }, (_, i) => ({
        id: `base-${i}`,
        text: `alpha filler filler filler filler ${i}`,
      })),
    ]),
  });

  const live = await createLivePack(base, [
    {
      id: 'live-long',
      text: `alpha ${Array.from({ length: 25 }, (_, i) => `unique${i}`).join(' ')}`,
    },
  ]);

  const roundTrip = await mountPack({ src: await live.serialize() });
  const queryOpts = { topK: 3, queryExpansion: { enabled: false } };

  assert.deepEqual(
    stableHits(live.query('alpha', queryOpts)),
    stableHits(query(roundTrip, 'alpha', queryOpts))
  );
});

test('validation probe', async () => {
  const base = await mountPack({
    src: await buildPack([
      {
        id: 'known',
        text: 'known doc',
      },
    ]),
  });

  await assert.rejects(createLivePack(base, [{ text: 'missing id' }]), /id/i);

  const live = await createLivePack(base);
  await assert.rejects(
    live.updateDocument({ id: 'missing', text: 'nope' }),
    /unknown id/i
  );
  await assert.rejects(live.removeDocument('missing'), /unknown id/i);
});

test('constructor validates options, graph flags, maxEdgesPerDoc, and ignores inherited options', async () => {
  const base = await mountPack({
    src: await buildPack([{ id: 'known', text: 'known doc' }], {
      graph: { enabled: false },
    }),
  });

  for (const badOpts of [null, 'opts', 42, []]) {
    assert.throws(() => new LivePack(base, badOpts), /options/i);
  }
  for (const badGraph of [null, 'yes', true, 1, []]) {
    assert.throws(() => new LivePack(base, { graph: badGraph }), /graph/i);
  }
  for (const badEnabled of ['false', 'true', 1, 0, null]) {
    assert.throws(
      () => new LivePack(base, { graph: { enabled: badEnabled } }),
      /graph\.enabled/i
    );
  }
  for (const badMax of [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '4',
  ]) {
    assert.throws(
      () => new LivePack(base, { graph: { maxEdgesPerDoc: badMax } }),
      /maxEdgesPerDoc/i
    );
  }

  // Inherited options must not silently enable graph or override actor.
  const inheritedOpts = Object.create({
    actor: 'proto-actor',
    graph: { enabled: true },
  });
  const live = new LivePack(base, inheritedOpts);
  await live.addDocument({ id: 'extra', text: 'Alice owns Bob' });
  const serialized = await mountPack({ src: await live.serialize() });
  assert.equal(serialized.meta.claimGraph, undefined);
  const patch = deserializePatchPack(await live.serializePatchPack());
  assert.equal(patch.ops[0]?.actor, 'live-pack');
});

test('createLivePack, addDocument, and updateDocument reject non-arrays, sparse arrays, arrays-as-docs, and inherited fields', async () => {
  const base = await mountPack({
    src: await buildPack([{ id: 'known', text: 'original text' }]),
  });

  await assert.rejects(createLivePack(base, 'abc'), /array/i);
  await assert.rejects(createLivePack(base, { id: 'a', text: 'x' }), /array/i);

  const sparse = [];
  sparse[1] = { id: 'a', text: 'sparse item' };
  await assert.rejects(createLivePack(base, sparse), /sparse/i);

  const live = await createLivePack(base);
  const arrDoc = Object.assign([], { id: 'arr', text: 'array doc' });
  await assert.rejects(live.addDocument(arrDoc), /object/i);

  const arrPatch = Object.assign([], { id: 'known', text: 'array patch' });
  await assert.rejects(live.updateDocument(arrPatch), /object/i);

  const protoOnlyDoc = Object.create({ id: 'proto', text: 'inherited text' });
  await assert.rejects(live.addDocument(protoOnlyDoc), /id/i);

  const docWithInheritedMeta = Object.assign(
    Object.create({ heading: 'Proto Heading', namespace: 'proto-ns' }),
    { id: 'own-doc', text: 'own body' }
  );
  await live.addDocument(docWithInheritedMeta);

  const patchWithInheritedFields = Object.assign(
    Object.create({
      text: 'hijacked text',
      heading: 'Hijacked Heading',
      namespace: 'hijacked-ns',
    }),
    { id: 'known' }
  );
  await live.updateDocument(patchWithInheritedFields);

  const roundTrip = await mountPack({ src: await live.serialize() });
  assert.deepEqual(buildDocsSnapshot(roundTrip, 'own-doc'), {
    text: 'own body',
    heading: null,
    namespace: null,
  });
  assert.deepEqual(buildDocsSnapshot(roundTrip, 'known'), {
    text: 'original text',
    heading: null,
    namespace: null,
  });
});

test('LivePack.query rejects invalid options and non-object or non-boolean semantic config', async () => {
  const base = await mountPack({
    src: await buildPack([{ id: 'known', text: 'alpha query target' }]),
  });
  const live = await createLivePack(base);

  for (const badOpts of [null, 'opts', 123, []]) {
    assert.throws(() => live.query('alpha', badOpts), /options/i);
  }
  for (const badSemantic of [true, 'dense', 1, null, []]) {
    assert.throws(
      () => live.query('alpha', { semantic: badSemantic }),
      /semantic/i
    );
  }
  for (const badEnabled of ['true', 'false', 1, 0, null]) {
    assert.throws(
      () => live.query('alpha', { semantic: { enabled: badEnabled } }),
      /semantic/i
    );
  }

  // Explicit { semantic: { enabled: false } } remains accepted.
  const hits = live.query('alpha', { semantic: { enabled: false } });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].source, 'known');
});

test('serialize and serializePatchPack capture a consistent FIFO snapshot under concurrent mutations', async () => {
  const base = await mountPack({
    src: await buildPack([{ id: 'base-doc', text: 'base gamma' }]),
  });
  const live = await createLivePack(base);

  const firstMutation = live.addDocument({ id: 'first', text: 'alpha first' });
  const packSnapshotPromise = live.serialize();
  const patchSnapshotPromise = live.serializePatchPack();
  const secondMutation = live.addDocument({
    id: 'second',
    text: 'beta second',
  });

  const [, packBytes, patchBytes] = await Promise.all([
    firstMutation,
    packSnapshotPromise,
    patchSnapshotPromise,
    secondMutation,
  ]);

  const snappedPack = await mountPack({ src: packBytes });
  assert.deepEqual(snappedPack.docIds, ['base-doc', 'first']);

  const snappedPatch = deserializePatchPack(patchBytes);
  assert.deepEqual(
    snappedPatch.ops.map((op) => op.id),
    ['first']
  );

  const replayed = await applyPatchPack(base, snappedPatch);
  assert.equal(replayed.query('first').length, 1);
  assert.equal(replayed.query('second').length, 0);
});

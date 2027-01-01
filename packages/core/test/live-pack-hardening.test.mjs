import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LivePack,
  buildPack,
  createLivePack,
  mountPack,
} from '../dist/index.js';

async function makePack(opts = {}) {
  const bytes = await buildPack(
    [{ id: 'doc-1', text: 'Knolo live pack search baseline.' }],
    opts
  );
  return mountPack({ src: bytes });
}

test('LivePack preserves base analyzer profile across mutations and serialize()', async () => {
  const base = await makePack({
    analyzer: 'knolo-analyzer/code-typescript-v1',
  });
  assert.equal(base.meta.analyzer?.id, 'knolo-analyzer/code-typescript-v1');

  const live = await createLivePack(base, [
    { id: 'doc-2', text: 'TypeScript analyzer test document.' },
  ]);
  await live.updateDocument({
    id: 'doc-2',
    text: 'TypeScript analyzer updated document.',
  });
  const serialized = await live.serialize();
  const remounted = await mountPack({ src: serialized });
  assert.equal(
    remounted.meta.analyzer?.id,
    'knolo-analyzer/code-typescript-v1'
  );
});

test('LivePack constructor and createLivePack validate base, opts, graph options, and dense docs arrays', async () => {
  const base = await makePack();

  for (const badBase of [null, undefined, [], {}, { meta: {}, blocks: 'nope' }]) {
    assert.throws(() => new LivePack(badBase), /mounted Pack/i);
  }
  for (const badOpts of [null, [], 'opts', 123]) {
    assert.throws(() => new LivePack(base, badOpts), /options must be an object/i);
  }
  for (const badGraph of [null, [], 'yes', 1]) {
    assert.throws(
      () => new LivePack(base, { graph: badGraph }),
      /graph options must be an object/i
    );
  }
  assert.throws(
    () => new LivePack(base, { graph: { enabled: 'true' } }),
    /graph\.enabled must be a boolean/i
  );
  for (const badMax of [0, -0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '4']) {
    assert.throws(
      () => new LivePack(base, { graph: { enabled: true, maxEdgesPerDoc: badMax } }),
      /maxEdgesPerDoc must be a positive safe integer/i
    );
  }

  // Inherited actor / graph options must not be used.
  const inheritedOpts = Object.create({
    actor: '   ',
    graph: { enabled: 'bad' },
  });
  assert.doesNotThrow(() => new LivePack(base, inheritedOpts));

  // createLivePack rejects non-array and sparse docs arrays before mutating.
  await assert.rejects(
    () => createLivePack(base, 'not-an-array'),
    /docs must be an array/i
  );
  const sparse = [];
  sparse[1] = { id: 'doc-2', text: 'sparse item' };
  await assert.rejects(
    () => createLivePack(base, sparse),
    /must not be sparse/i
  );
});

test('LivePack.addDocument and updateDocument reject arrays and inherited fields and snapshot single-read getters', async () => {
  const live = await createLivePack(await makePack());

  const arrDoc = Object.assign([], { id: 'arr-doc', text: 'body' });
  await assert.rejects(() => live.addDocument(arrDoc), /document objects/i);
  await assert.rejects(() => live.updateDocument(arrDoc), /expects an object/i);

  const inheritedDoc = Object.create({ id: 'inh-doc', text: 'inherited text' });
  await assert.rejects(() => live.addDocument(inheritedDoc), /id must be/i);

  const inheritedPatch = Object.create({ id: 'doc-1', text: 'updated' });
  await assert.rejects(() => live.updateDocument(inheritedPatch), /id must be/i);

  // Single-read getter on addDocument
  let textReads = 0;
  await live.addDocument({
    id: 'doc-getter',
    get text() {
      textReads += 1;
      return textReads === 1 ? 'captured single read' : 'second read';
    },
  });
  assert.equal(textReads, 1);
  assert.equal(live.query('captured').length, 1);
});

test('LivePack.query validates query string, blocks non-enumerable semantic keys, and snapshots options in one pass', async () => {
  const live = await createLivePack(await makePack());

  for (const badQuery of [null, undefined, 123, {}, []]) {
    assert.throws(() => live.query(badQuery), /query must be a string/i);
  }

  // Non-enumerable semantic property must still be caught and rejected.
  const hiddenSemantic = {};
  Object.defineProperty(hiddenSemantic, 'topN', {
    value: 5,
    enumerable: false,
  });
  assert.throws(
    () => live.query('knolo', { semantic: hiddenSemantic }),
    /not supported/i
  );

  // Non-enumerable top-level semantic property must also be caught.
  const hiddenTopLevel = {};
  Object.defineProperty(hiddenTopLevel, 'semantic', {
    value: { enabled: true },
    enumerable: false,
  });
  assert.throws(() => live.query('knolo', hiddenTopLevel), /not supported/i);

  // Getter TOCTOU on topK: only read once during single-pass validation + execution.
  let topKReads = 0;
  const opts = {
    get topK() {
      topKReads += 1;
      return topKReads === 1 ? 1 : -5;
    },
  };
  assert.equal(live.query('knolo', opts).length, 1);
  assert.equal(topKReads, 1);
});

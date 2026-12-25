import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createLivePack,
  LivePack,
  mountPack,
} from '../dist/index.js';

async function makeLive() {
  const bytes = await buildPack([{ id: 'doc-1', text: 'Knolo live pack search.' }]);
  const pack = await mountPack({ src: bytes });
  return createLivePack(pack);
}

test('LivePack.query fails closed on malformed or non-object semantic options', async () => {
  const live = await makeLive();

  assert.throws(() => live.query('knolo', null), /options/i);
  assert.throws(() => live.query('knolo', []), /options/i);

  for (const semantic of [null, false, 0, '', true, 'on', []]) {
    assert.throws(() => live.query('knolo', { semantic }), /semantic/i);
  }

  assert.throws(
    () => live.query('knolo', { semantic: { enabled: 'yes' } }),
    /semantic/i
  );
  assert.throws(
    () => live.query('knolo', { semantic: { enabled: true } }),
    /not supported/i
  );
  assert.throws(
    () => live.query('knolo', { semantic: { topN: 5 } }),
    /not supported/i
  );
});

test('LivePack.query still accepts disabled semantic object and ignores inherited semantic', async () => {
  const live = await makeLive();
  assert.equal(live.query('knolo', { semantic: { enabled: false } }).length, 1);
  assert.equal(live.query('knolo', { semantic: {} }).length, 1);
  const inherited = Object.create({ semantic: { enabled: true } });
  assert.equal(live.query('knolo', inherited).length, 1);
});

test('createLivePack rejects semantic build options instead of dropping them', async () => {
  const docs = [{ id: 'doc-1', text: 'Knolo live pack search.' }];
  const semantic = {
    enabled: true,
    modelId: 'text-embedding-3-small',
    embeddings: [new Float32Array([1, 0])],
  };
  const base = await mountPack({ src: await buildPack(docs, { semantic }) });

  for (const rejected of [{ semantic }, { semantic: { modelId: 'model' } }]) {
    await assert.rejects(
      createLivePack(base, [], rejected),
      /semantic build options are not supported/
    );
    assert.throws(
      () => new LivePack(base, rejected),
      /semantic build options are not supported/
    );
  }
  for (const malformed of [null, true, 'on', [], { enabled: 'yes' }]) {
    await assert.rejects(
      createLivePack(base, [], { semantic: malformed }),
      /LivePack: semantic/
    );
  }

  for (const accepted of [undefined, {}, { enabled: false }]) {
    const live = await createLivePack(base, docs, { semantic: accepted });
    assert.equal(live.query('knolo').length, 1);
  }
});

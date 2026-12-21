import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createLivePack, mountPack } from '../dist/index.js';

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

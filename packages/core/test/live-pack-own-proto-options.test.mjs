import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createLivePack, mountPack } from '../dist/index.js';

async function makeLive() {
  const bytes = await buildPack([
    { id: 'a', text: 'valve inspection alpha report' },
    { id: 'b', text: 'valve inspection beta report' },
    { id: 'c', text: 'valve inspection gamma report' },
    { id: 'd', text: 'valve inspection delta report' },
  ]);
  return createLivePack(await mountPack({ src: bytes }));
}

test('an own __proto__ option does not act as the options prototype', async () => {
  const live = await makeLive();
  const plain = live.query('valve inspection', {});
  const smuggled = live.query(
    'valve inspection',
    JSON.parse('{"__proto__":{"topK":1}}')
  );
  assert.equal(plain.length, 4);
  assert.equal(smuggled.length, plain.length);
});

test('an own __proto__ value is not validated as an option', async () => {
  const live = await makeLive();
  assert.doesNotThrow(() =>
    live.query('valve inspection', JSON.parse('{"__proto__":{"topK":"x"}}'))
  );
});

test('ordinary query options still apply', async () => {
  const live = await makeLive();
  assert.equal(live.query('valve inspection', { topK: 2 }).length, 2);
});

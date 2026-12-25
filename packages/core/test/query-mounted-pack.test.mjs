import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createLivePack,
  mountPack,
  query,
  queryWithPlan,
  queryWithReceipt,
} from '../dist/index.js';

const bytes = await buildPack([{ id: 'pump', text: 'valve pump seal' }]);
const functions = { query, queryWithPlan, queryWithReceipt };

test('querying a pack that is not awaited says so', async () => {
  const pending = mountPack({ src: bytes });
  for (const [name, run] of Object.entries(functions)) {
    assert.throws(
      () => run(pending, 'valve'),
      (error) =>
        error instanceof TypeError && /await mountPack/.test(error.message),
      name
    );
    assert.equal(run(await pending, 'valve').length ?? 1, 1, name);
  }
});

test('querying something else than a mounted pack names mountPack()', async () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const live = await createLivePack(await mountPack({ src: bytes }));
  const cases = {
    undefined,
    null: null,
    'pack bytes': bytes,
    'live pack': live,
    'swapped arguments': 'valve',
    'empty object': {},
    'revoked Proxy': proxy,
  };
  for (const [name, pack] of Object.entries(cases)) {
    for (const run of Object.values(functions)) {
      assert.throws(
        () => run(pack, 'valve'),
        {
          name: 'TypeError',
          message:
            'query(...): the first argument must be a pack from mountPack().',
        },
        name
      );
    }
  }
});

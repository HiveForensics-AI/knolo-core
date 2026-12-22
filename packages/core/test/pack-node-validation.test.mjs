import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('Node mountPack rejects malformed options, inherited src, empty strings, and invalid src types', async () => {
  const bytes = await buildPack([{ id: 'd1', text: 'node mount validation' }], {
    format: 4,
    graph: { enabled: false },
  });

  for (const badOpts of [null, undefined, [], 'path.knolo', {}, Object.create({ src: bytes })]) {
    await assert.rejects(() => mountPack(badOpts), TypeError);
  }
  for (const blank of ['', '   ']) {
    await assert.rejects(() => mountPack({ src: blank }), /non-empty string/i);
  }
  for (const badSrc of [null, undefined, 123, {}, []]) {
    await assert.rejects(() => mountPack({ src: badSrc }), TypeError);
  }

  const ok = await mountPack({ src: bytes });
  assert.deepEqual(ok.blocks, ['node mount validation']);
});

test('Node mountPack treats Windows drive-relative paths as local files instead of passing them to fetch', async () => {
  let fetchCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('stubbed fetch rejected');
  };
  try {
    await assert.rejects(() => mountPack({ src: 'Z:nonexistent-knolo-drive-rel.knolo' }), (err) => {
      assert.equal(fetchCalled, false, 'drive-relative path should not invoke fetch()');
      assert.ok(err && typeof err === 'object');
      return true;
    });
    await assert.rejects(
      () => mountPack({ src: 'x://example.com/pack.knolo' }),
      (err) => {
        assert.equal(fetchCalled, true, 'single-letter URL scheme with :// should invoke fetch()');
        assert.match(String(err), /stubbed fetch rejected/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { collectRegistryList } from '../bin/registry/pages.mjs';

function okJson(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    text: async () => JSON.stringify(body),
  };
}

test('collectRegistryList avoids stack overflow on large pages and strips caller cursor from searchParams', async () => {
  // Large single-page legacy catalog (200k items) must not overflow the call stack.
  const large = Array.from({ length: 200_000 }, (_, i) => ({ id: `p${i}` }));
  const largeRes = await collectRegistryList({
    registry: 'https://registry.example.test',
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl: async () => okJson({ packs: large }),
  });
  assert.equal(largeRes.items.length, 200_000);

  // Caller-supplied searchParams.cursor must not leak into page 0 and bypass repeated-cursor detection.
  const seenUrls = [];
  let pageCall = 0;
  const res = await collectRegistryList({
    registry: 'https://registry.example.test',
    segments: ['packs'],
    searchParams: { q: 'docs', cursor: 'c1' },
    itemKey: 'packs',
    fetchImpl: async (url) => {
      seenUrls.push(String(url));
      pageCall += 1;
      if (pageCall === 1) {
        return okJson({ packs: [{ id: 'a' }], nextCursor: 'c1' });
      }
      return okJson({ packs: [{ id: 'b' }] });
    },
  });
  assert.equal(new URL(seenUrls[0]).searchParams.has('cursor'), false);
  assert.equal(new URL(seenUrls[1]).searchParams.get('cursor'), 'c1');
  assert.deepEqual(
    res.items.map((item) => item.id),
    ['a', 'b']
  );
});

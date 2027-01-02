import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  buildPack,
  makeContextPatch,
  mountPack,
  query,
} from '../dist/index.js';

const docs = await readFile(new URL('../DOCS.md', import.meta.url), 'utf8');

test('DOCS.md names the snippet limits that makeContextPatch uses', () => {
  const rows = [
    ...docs.matchAll(
      /^\| `(mini|small|full)`( \(default\))? \| (\d+) \| (\d+) \|\r?$/gm
    ),
  ];
  assert.deepEqual(
    rows.map((row) => row[1]),
    ['mini', 'small', 'full']
  );

  const hits = Array.from({ length: 40 }, (_, blockId) => ({
    blockId,
    score: 1,
    text: 'x'.repeat(5000),
  }));
  for (const [, budget, isDefault, snippets, characters] of rows) {
    const patch = makeContextPatch(hits, { budget });
    assert.equal(patch.snippets.length, Number(snippets), budget);
    for (const { text } of patch.snippets) {
      // A cut text ends with one ellipsis character after the limit.
      assert.equal(text, 'x'.repeat(Number(characters)) + '…', budget);
    }
    assert.deepEqual([patch.definitions, patch.facts], [[], []]);
    if (isDefault) assert.deepEqual(makeContextPatch(hits), patch);
  }
  assert.equal(rows.filter((row) => row[2]).length, 1);
});

test('equal scores are ordered by block id, as DOCS.md says', async () => {
  assert.match(docs, /equal scores are ordered by block id/);
  // The texts have no other word in common, so the diversity step keeps the order.
  const texts = ['alpha bcd', 'alpha efg', 'alpha ijk', 'alpha mno'];
  for (const order of [texts, [...texts].reverse()]) {
    const pack = await mountPack({
      src: await buildPack(order.map((text, i) => ({ id: `d${i}`, text }))),
    });
    const hits = query(pack, 'alpha', {
      topK: 4,
      queryExpansion: { enabled: false },
    });
    assert.equal(new Set(hits.map((hit) => hit.score)).size, 1);
    assert.deepEqual(
      hits.map((hit) => hit.blockId),
      [0, 1, 2, 3]
    );
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';

test('diversifyAndDedupe filters NaN scores, enforces dedupe without fallback reversal, and normalizes options', () => {
  // Non-finite scores must not outrank finite scores or be returned.
  const withNaN = diversifyAndDedupe(
    [
      { blockId: 0, score: Number.NaN, text: 'alpha bravo charlie delta' },
      { blockId: 1, score: 10, text: 'echo foxtrot golf hotel' },
    ],
    { k: 2 }
  );
  assert.deepEqual(
    withNaN.map((h) => h.blockId),
    [1]
  );

  // Directional containment sim must not bypass dedupe via pool[0] fallback and reversed sim(x, pick).
  const directional = diversifyAndDedupe(
    [
      { blockId: 1, score: 10, text: 'alpha bravo charlie delta echo' },
      { blockId: 2, score: 9, text: 'alpha bravo' },
    ],
    {
      k: 2,
      simThreshold: 0.9,
      sim: (cand, kept) => (kept.text.includes(cand.text) ? 1.0 : 0.2),
    }
  );
  assert.deepEqual(
    directional.map((h) => h.blockId),
    [1]
  );

  // Fractional k must floor cleanly (k: 1.5 -> at most 1 result).
  const fractionalK = diversifyAndDedupe(
    [
      { blockId: 1, score: 10, text: 'one two three four five' },
      { blockId: 2, score: 9, text: 'six seven eight nine ten' },
    ],
    { k: 1.5 }
  );
  assert.equal(fractionalK.length, 1);

  // NaN simThreshold must fall back to default 0.92 instead of disabling dedupe.
  const dupText = 'identical clause text with enough words for five gram shingles';
  const nanThreshold = diversifyAndDedupe(
    [
      { blockId: 1, score: 10, text: dupText },
      { blockId: 2, score: 9, text: dupText },
    ],
    { k: 2, simThreshold: Number.NaN }
  );
  assert.equal(nanThreshold.length, 1);

  // simThreshold <= 0 must still keep the first hit when kept is empty.
  const zeroThreshold = diversifyAndDedupe(
    [{ blockId: 1, score: 10, text: 'alpha bravo charlie' }],
    { k: 1, simThreshold: 0 }
  );
  assert.equal(zeroThreshold.length, 1);
});

test('query fills topK with the next matches when near-duplicates use up the candidate pool', async () => {
  // Thirty releases of one page differ only in their version number.
  const releases = Array.from({ length: 30 }, (_, i) => ({
    id: `v${i}/install`,
    text: `Install release ${i}: install the package, restart the server, open the dashboard and sign in with the administrator account to finish the installation of this product.`,
  }));
  const guides = [
    {
      id: 'docker',
      text: 'To install with Docker, pull the image first and then start one container for each worker of the cluster.',
    },
    {
      id: 'windows',
      text: 'On Windows you can also install a service, so that the program starts together with the computer and keeps running after a sign-out.',
    },
    {
      id: 'docker-copy',
      text: 'To install with Docker, pull the image first and then start one container for each worker of the cluster!',
    },
  ];
  for (const format of [3, 4]) {
    const pack = await mountPack({
      src: await buildPack([...releases, ...guides], { format }),
    });
    const options = { queryExpansion: { enabled: false } };
    const sources = (topK) =>
      query(pack, 'install', { ...options, topK }).map((hit) => hit.source);
    assert.deepEqual(sources(1), ['v0/install']);
    for (const topK of [2, 3, 5, 10]) {
      assert.deepEqual(
        sources(topK),
        ['v0/install', 'docker', 'windows'].slice(0, topK),
        `format ${format}, topK ${topK}`
      );
    }
    const { receipt } = queryWithReceipt(pack, 'install', {
      ...options,
      topK: 3,
    });
    assert.equal(receipt.hits.length, 3);
    verifyReceipt(receipt, pack);
  }
});

test('query reads a limited number of further matches to fill topK', async () => {
  const copies = (count) =>
    Array.from({ length: count }, (_, i) => ({
      id: `copy${i}`,
      text: 'install',
    }));
  const guide = { id: 'guide', text: 'install with a long guide for docker' };
  for (const [count, expected] of [
    [2009, ['copy0', 'guide']],
    [2010, ['copy0']],
  ]) {
    const src = await buildPack([...copies(count), guide]);
    const hits = query(await mountPack({ src }), 'install', {
      topK: 2,
      queryExpansion: { enabled: false },
    });
    assert.deepEqual(
      hits.map((hit) => hit.source),
      expected
    );
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createRanker } from '../experiments/kar-theory/src/lexical.mjs';

function makeApi() {
  const tokenize = (text) =>
    String(text)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map((term, pos) => ({ term, pos }));
  const normalize = (s) =>
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .trim();
  const seenHardConstraints = [];
  return {
    seenHardConstraints,
    api: {
      tokenize,
      parsePhrases: (q) =>
        [...String(q).matchAll(/"([^"]+)"/g)].map((m) =>
          m[1].trim().split(/\s+/).filter(Boolean)
        ),
      normalize,
      rankBM25L: (cands) =>
        [...cands.keys()].map((blockId) => ({ blockId, score: 1 })),
      minCoverSpan: () => 1,
      proximityMultiplier: () => 1,
      diversifyAndDedupe: (pool) => pool,
      applyHardConstraints: (_pack, _cands, opts) => {
        seenHardConstraints.push(opts.requiredPhrases);
      },
      createLegacyLexicalPostingsReader: () => ({
        hasTerm: () => true,
        termOrder: () => 0,
        documentFrequency: () => 1,
        read: () => [{ blockId: 0, termFrequency: 1, positions: [0] }],
      }),
      createVqfLexicalPostingsReader: () => {
        throw new Error('unused');
      },
      expandQueryWithGraph: (_p, q) => q,
      query: () => [],
    },
  };
}

test('containsPhrase returns false when phrase tokens normalize to empty sequence', () => {
  const { api } = makeApi();
  const ranker = createRanker(api);
  assert.equal(typeof ranker.containsPhrase, 'function');
  assert.equal(ranker.containsPhrase('alpha beta gamma', ['---']), false);
  assert.equal(ranker.containsPhrase('', ['!!!']), false);
  assert.equal(ranker.containsPhrase('alpha beta gamma', []), false);
  assert.equal(
    ranker.containsPhrase('alpha beta gamma', ['alpha', 'beta']),
    true
  );
  assert.equal(
    ranker.containsPhrase('alpha beta gamma', ['beta', 'alpha']),
    false
  );
});

test('rankLexical omits punctuation-only quoted phrases from requiredPhrases', () => {
  const { api, seenHardConstraints } = makeApi();
  const ranker = createRanker(api);
  const pack = {
    lexicon: new Map([['alpha', 1]]),
    postings: new Uint32Array([1, 1, 1, 0, 0]),
    blocks: ['alpha beta'],
    blockTokenLens: [2],
    meta: { version: 3 },
  };
  ranker.rankLexical(pack, '"---" alpha', {
    queryExpansion: { enabled: false },
  });
  assert.ok(seenHardConstraints.length > 0);
  for (const reqs of seenHardConstraints) {
    assert.deepEqual(reqs, []);
  }
});

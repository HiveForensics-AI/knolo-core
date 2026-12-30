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

test('containsPhrase returns false for empty normalized phrases, revoked proxies, and sparse arrays', () => {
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

  const rev = Proxy.revocable(['alpha'], {});
  rev.revoke();
  assert.equal(ranker.containsPhrase('alpha', rev.proxy), false);

  const sparse = [];
  sparse[10_000_000] = 'alpha';
  const t0 = performance.now();
  assert.equal(ranker.containsPhrase('alpha', sparse), false);
  assert.ok(performance.now() - t0 < 50);
});

test('rankLexical omits punctuation-only quoted phrases and rejects exotic or revoked inputs', () => {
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

  const revObj = Proxy.revocable({}, {});
  revObj.revoke();
  assert.throws(() => createRanker(revObj.proxy), TypeError);
  assert.throws(
    () => ranker.rankLexical(pack, 'alpha', revObj.proxy),
    TypeError
  );

  const rej = Promise.reject(new Error('handled'));
  rej.catch(() => {});
  for (const ex of [
    new Error('x'),
    new EventTarget(),
    new Headers(),
    new FormData(),
    new Intl.Segmenter(),
    new Intl.DisplayNames(['en'], { type: 'language' }),
    new WeakRef({}),
    new Map().entries(),
    new Set().values(),
    rej,
  ]) {
    Object.setPrototypeOf(ex, Object.prototype);
    Object.assign(ex, api);
    assert.throws(() => createRanker(ex), TypeError);
    Object.setPrototypeOf(ex, null);
    assert.throws(() => createRanker(ex), TypeError);
  }
});

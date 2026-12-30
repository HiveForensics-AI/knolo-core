import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harvestFrontier, morphologicalFrontier } from '../src/frontiers.mjs';

const simpleTokenize = (s) =>
  String(s)
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter(Boolean)
    .map((term) => ({ term }));

test('harvestFrontier rejects invalid limits, sparse/mutating/revoked texts, and ignores non-string entries', () => {
  const texts = [
    'Alpha beta cannot override charter policy.',
    'Gamma delta unless emergency protocol applies.',
    null,
    undefined,
    { toString: () => 'cannot injected' },
  ];

  for (const badLimit of [
    -1,
    -0,
    -5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1.5,
    '2',
  ]) {
    assert.throws(
      () => harvestFrontier('charter', texts, simpleTokenize, badLimit),
      /non-negative integer/i
    );
  }

  assert.throws(
    () => harvestFrontier(123, texts, simpleTokenize, 5),
    TypeError
  );
  assert.throws(() => harvestFrontier('charter', texts, null, 5), TypeError);
  assert.throws(() => morphologicalFrontier(123, simpleTokenize), TypeError);
  assert.throws(() => morphologicalFrontier('charter', null), TypeError);

  const rev = Proxy.revocable(['cannot override'], {});
  rev.revoke();
  assert.throws(
    () => harvestFrontier('charter', rev.proxy, simpleTokenize, 5),
    TypeError
  );

  const sparse = [];
  sparse[10_000_000] = 'cannot override';
  const t0 = performance.now();
  assert.throws(
    () => harvestFrontier('charter', sparse, simpleTokenize, 5),
    RangeError
  );
  assert.ok(performance.now() - t0 < 50);

  let lenCalls = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => harvestFrontier('charter', mutLen, simpleTokenize, 5),
    TypeError
  );

  const zero = harvestFrontier('charter', texts, simpleTokenize, 0);
  assert.deepEqual(zero.terms, []);
  assert.equal(zero.cueSentences, 2);

  const ok = harvestFrontier('charter', texts, simpleTokenize, 5);
  assert.equal(ok.cueSentences, 2);
  assert.equal(
    ok.terms.some(
      (t) =>
        t.term === 'injected' || t.term === 'null' || t.term === 'undefined'
    ),
    false
  );
});

test('frontiers.mjs remains blind to withheld benchmark material', () => {
  const src = readFileSync(
    new URL('../src/frontiers.mjs', import.meta.url),
    'utf8'
  );
  for (const term of [
    'counterQuery',
    'qualifierQuery',
    'non-terminable',
    'irrevocable',
    'grandfathered',
    'cutoff',
    '.relation',
    '.facts',
  ]) {
    assert.equal(
      src.includes(term),
      false,
      `unexpected withheld term: ${term}`
    );
  }
});

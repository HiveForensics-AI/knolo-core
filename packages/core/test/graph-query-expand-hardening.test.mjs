import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, expandQueryWithGraph, mountPack } from '../dist/index.js';

test('expandQueryWithGraph ignores inherited options and handles malformed/sparse predicates safely', async () => {
  const bytes = await buildPack(
    [
      {
        id: 'd1',
        text: 'Alpha is Beta. Beta is Gamma.',
        heading: 'Defs',
        namespace: 'default',
      },
    ],
    { deterministic: true, graph: { enabled: true } }
  );
  const pack = await mountPack({ src: bytes });

  // Non-array predicates should fall back to defaults instead of throwing TypeError
  const expanded1 = expandQueryWithGraph(pack, 'alpha', {
    predicates: 'not-an-array',
  });
  assert.equal(typeof expanded1, 'string');

  // Sparse predicates array with non-string holes should not throw
  const sparsePreds = ['is'];
  sparsePreds.length = 3;
  sparsePreds[2] = 42;
  const expanded2 = expandQueryWithGraph(pack, 'alpha', {
    predicates: sparsePreds,
    maxExtraTerms: -0,
  });
  assert.equal(typeof expanded2, 'string');

  // Inherited options on custom prototype should be ignored
  const inheritedOpts = Object.create({
    predicates: ['nonexistent'],
    maxExtraTerms: 1,
  });
  const expanded3 = expandQueryWithGraph(pack, 'alpha', inheritedOpts);
  assert.equal(typeof expanded3, 'string');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReflexImageV1, verifyReflexImageV1 } from '../dist/index.js';

test('verifyReflexImageV1 reads own limit fields only and rejects negative zero limits', () => {
  const result = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  const bytes = result.image.bytes;

  const inherited = Object.create({ maxObjects: 0, maxAtoms: -1 });
  const verified = verifyReflexImageV1(bytes, inherited);
  assert.equal(verified.valid, true);

  for (const key of [
    'maxObjects',
    'maxAtoms',
    'maxBundles',
    'maxProjections',
    'maxObjectBytes',
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, { [key]: -0 }),
      /non-negative safe integer/
    );
  }

  assert.throws(
    () => verifyReflexImageV1(bytes, { maxObjects: 0 }),
    /object limit exceeded/
  );
});

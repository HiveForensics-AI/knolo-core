import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReflexImageV1 } from '../dist/compiler.js';

test('buildReflexImageV1 rejects array/inherited inputs, sparse atoms/bundles/sources, and invalid sources/actor', () => {
  assert.throws(
    () =>
      buildReflexImageV1(
        Object.assign([], { namespace: 'a', atoms: [], bundles: [] })
      ),
    /namespace is required/
  );

  assert.throws(
    () =>
      buildReflexImageV1(
        Object.create({ namespace: 'a', atoms: [], bundles: [] })
      ),
    /namespace is required/
  );

  const sparseAtoms = [];
  sparseAtoms.length = 1;
  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'a',
        atoms: sparseAtoms,
        bundles: [],
      }),
    /atoms must not be sparse/
  );

  const sparseBundles = [];
  sparseBundles.length = 1;
  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'a',
        atoms: [],
        bundles: sparseBundles,
      }),
    /bundles must not be sparse/
  );

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'a',
        atoms: [],
        bundles: [],
        sources: [{ bytes: 'not-bytes' }],
      }),
    /source bytes must be a Uint8Array/
  );

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'a',
        atoms: [],
        bundles: [],
        actor: '   ',
      }),
    /actor must be a non-empty string/
  );

  // Empty valid build still succeeds.
  const built = buildReflexImageV1({
    namespace: 'a',
    atoms: [],
    bundles: [],
  });
  assert.ok(built.behaviorRoot.startsWith('sha256-'));
});

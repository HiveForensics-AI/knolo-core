import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReflexImageV1 } from '../dist/index.js';

function atom(key) {
  return {
    schema: 'knolo.reflex.atom/v1',
    type: 'fact',
    key,
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { note: key },
  };
}

function bundle(key) {
  return {
    schema: 'knolo.reflex.bundle/v1',
    key,
    namespace: 'support',
    requiredAtomIds: [],
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  };
}

test('atoms are validated and used from the same read', () => {
  const validated = [atom('support.good')];
  const swapped = [atom('support.bad-one'), atom('support.bad-two')];
  let reads = 0;
  const built = buildReflexImageV1({
    namespace: 'support',
    bundles: [],
    get atoms() {
      return reads++ < 4 ? validated : swapped;
    },
  });
  assert.equal(built.manifest.atomIds.length, 1);
});

test('bundles are validated and used from the same read', () => {
  const validated = [bundle('support.a')];
  const swapped = [bundle('support.a'), bundle('support.b')];
  let reads = 0;
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    get bundles() {
      return reads++ < 3 ? validated : swapped;
    },
  });
  assert.equal(built.manifest.bundleIds.length, 1);
});

test('a plain build with one atom and one bundle still succeeds', () => {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [atom('support.good')],
    bundles: [bundle('support.a')],
  });
  assert.equal(built.manifest.atomIds.length, 1);
  assert.equal(built.manifest.bundleIds.length, 1);
  assert.ok(built.behaviorRoot.startsWith('sha256-'));
});

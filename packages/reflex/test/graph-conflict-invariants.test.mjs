import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  REFLEX_SCHEMA_VERSIONS,
  verifyReflexImageV1,
} from '../dist/index.js';

function makeAtom(key, extra = {}) {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key,
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { rule: key },
    ...extra,
  };
}

test('verifyReflexImageV1 rejects self-conflicts and contradictory require/conflict relations', () => {
  const selfConflict = buildReflexImageV1({
    namespace: 'support',
    atoms: [makeAtom('support.self', { conflicts: ['support.self'] })],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(selfConflict.image.bytes),
    /cannot conflict with itself/
  );

  const contradictory = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.target'),
      makeAtom('support.both', {
        requires: ['support.target'],
        conflicts: ['support.target'],
      }),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(contradictory.image.bytes),
    /requires and conflicts with the same atom/
  );

  const valid = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a'),
      makeAtom('support.b', { conflicts: ['support.a'] }),
    ],
    bundles: [],
  });
  assert.equal(verifyReflexImageV1(valid.image.bytes).valid, true);
});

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

test('verifyReflexImageV1 rejects asymmetric require/conflict contradictions', () => {
  const asymmetric = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a', { requires: ['support.b'] }),
      makeAtom('support.b', { conflicts: ['support.a'] }),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(asymmetric.image.bytes),
    /dependency closure contains conflicting atoms: support\.a/
  );
});

test('verifyReflexImageV1 rejects transitive require/conflict contradictions', () => {
  const transitive = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.c'),
      makeAtom('support.b', { requires: ['support.c'] }),
      makeAtom('support.a', {
        requires: ['support.b'],
        conflicts: ['support.c'],
      }),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(transitive.image.bytes),
    /dependency closure contains conflicting atoms: support\.a/
  );
});

test('verifyReflexImageV1 rejects atoms whose required dependencies conflict with each other', () => {
  const branchConflict = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.shared'),
      makeAtom('support.left', {
        requires: ['support.shared'],
        conflicts: ['support.right'],
      }),
      makeAtom('support.right', { requires: ['support.shared'] }),
      makeAtom('support.root', {
        requires: ['support.left', 'support.right'],
      }),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(branchConflict.image.bytes),
    /dependency closure contains conflicting atoms: support\.root/
  );
});

test('verifyReflexImageV1 accepts diamond DAGs and independent conflicting atoms', () => {
  const valid = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.shared'),
      makeAtom('support.left', { requires: ['support.shared'] }),
      makeAtom('support.right', { requires: ['support.shared'] }),
      makeAtom('support.root', {
        requires: ['support.left', 'support.right'],
      }),
      makeAtom('support.unrelated', { conflicts: ['support.left'] }),
    ],
    bundles: [],
  });
  assert.equal(verifyReflexImageV1(valid.image.bytes).valid, true);
});

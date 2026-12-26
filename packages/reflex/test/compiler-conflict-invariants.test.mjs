import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  REFLEX_SCHEMA_VERSIONS,
  selectReflexContextV1,
  verifyReflexImageV1,
} from '../dist/index.js';

function makeAtom(key, overrides = {}) {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    key,
    type: 'procedure',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { steps: [`step ${key}`] },
    ...overrides,
  };
}

function makeBundle(requiredAtomKeys) {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'bundle.main',
    namespace: 'support',
    requiredAtomKeys,
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  };
}

test('buildReflexImageV1 rejects self-conflicting atoms before emitting an unverifiable image', () => {
  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [makeAtom('support.a0', { conflicts: ['support.a0'] })],
        bundles: [makeBundle(['support.a0'])],
      }),
    /Reflex atom cannot conflict with itself: support\.a0/
  );
});

test('buildReflexImageV1 rejects atoms that both require and conflict with the same target by key or digest', () => {
  const base = buildReflexImageV1({
    namespace: 'support',
    atoms: [makeAtom('support.a0')],
    bundles: [makeBundle(['support.a0'])],
  });
  const a0Id = base.manifest.atomIds[0];

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [
          makeAtom('support.a0'),
          makeAtom('support.a1', {
            requires: ['support.a0'],
            conflicts: ['support.a0'],
          }),
        ],
        bundles: [makeBundle(['support.a0'])],
      }),
    /Reflex atom requires and conflicts with the same atom: support\.a1/
  );

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [
          makeAtom('support.a0'),
          makeAtom('support.a1', {
            requires: ['support.a0'],
            conflicts: [a0Id],
          }),
        ],
        bundles: [makeBundle(['support.a0'])],
      }),
    /Reflex atom requires and conflicts with the same atom: support\.a1/
  );

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [
          makeAtom('support.a0'),
          makeAtom('support.a1', {
            requires: [a0Id],
            conflicts: ['support.a0'],
          }),
        ],
        bundles: [makeBundle(['support.a0'])],
      }),
    /Reflex atom requires and conflicts with the same atom: support\.a1/
  );
});

test('buildReflexImageV1 still builds verifiable images with distinct requires and conflicts', async () => {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a0'),
      makeAtom('support.a1'),
      makeAtom('support.a2', {
        requires: ['support.a0'],
        conflicts: ['support.a1'],
      }),
    ],
    bundles: [makeBundle(['support.a2'])],
  });
  const verified = verifyReflexImageV1(built.image.bytes);
  assert.equal(verified.valid, true);
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const selected = selectReflexContextV1(session, 'step support.a2');
  assert.equal(selected.disposition, 'ready');
});

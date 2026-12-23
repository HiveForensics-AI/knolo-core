import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  computeReflexBehaviorRootV1,
  REFLEX_SCHEMA_VERSIONS,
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

function makeBundle(overrides = {}) {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'bundle.main',
    namespace: 'support',
    requiredAtomKeys: ['support.a0'],
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
    ...overrides,
  };
}

test('buildReflexImageV1 handles deep DAGs iteratively without stack overflow and detects cycles', () => {
  const depth = 6000;
  const atoms = [];
  for (let i = 0; i < depth; i += 1) {
    atoms.push(
      makeAtom(`support.a${i}`, {
        requires: i > 0 ? [`support.a${i - 1}`] : [],
      })
    );
  }
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms,
    bundles: [makeBundle({ requiredAtomKeys: [`support.a${depth - 1}`] })],
  });
  assert.equal(built.manifest.atomIds.length, depth);

  atoms[0] = makeAtom('support.a0', { requires: [`support.a${depth - 1}`] });
  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms,
        bundles: [makeBundle()],
      }),
    /dependency cycle/
  );
});

test('buildReflexImageV1 rejects duplicate resolved relations/sources, fake Uint8Array, inherited actor/meta, and invalid bundles', () => {
  const baseA0 = buildReflexImageV1({
    namespace: 'support',
    atoms: [makeAtom('support.a0')],
    bundles: [makeBundle()],
  });
  const a0Id = baseA0.manifest.atomIds[0];

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [
          makeAtom('support.a0'),
          makeAtom('support.a1', { requires: ['support.a0', a0Id] }),
        ],
        bundles: [makeBundle()],
      }),
    /Duplicate Reflex atom dependency/
  );

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [
          makeAtom('support.a0'),
          makeAtom('support.a1', { conflicts: ['support.a0', a0Id] }),
        ],
        bundles: [makeBundle()],
      }),
    /Duplicate Reflex atom conflict/
  );

  const bytes = new TextEncoder().encode('same evidence');
  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [makeAtom('support.a0')],
        bundles: [makeBundle()],
        sources: [{ bytes }, { bytes }],
      }),
    /Duplicate Reflex source/
  );

  const fakeBytes = Object.create(Uint8Array.prototype);
  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [makeAtom('support.a0')],
        bundles: [makeBundle()],
        sources: [{ bytes: fakeBytes }],
      }),
    /Uint8Array/
  );

  const protoInput = Object.create({ actor: 'evil-inherited-actor' });
  protoInput.namespace = 'support';
  protoInput.atoms = [makeAtom('support.a0')];
  protoInput.bundles = [makeBundle()];
  const protoSource = Object.create({ meta: { injected: true } });
  protoSource.bytes = bytes;
  protoInput.sources = [protoSource];
  const built = buildReflexImageV1(protoInput);
  assert.equal(built.manifest.sourceIds.length, 1);

  assert.throws(() =>
    buildReflexImageV1({
      namespace: 'support',
      atoms: [makeAtom('support.a0')],
      bundles: [makeBundle({ triggerMode: '' })],
    })
  );

  assert.throws(
    () =>
      buildReflexImageV1({
        namespace: 'support',
        atoms: [makeAtom('support.a0'), makeAtom('support.a1')],
        bundles: [
          makeBundle({
            requiredAtomKeys: ['support.a0'],
            atomKeys: ['support.a1'],
          }),
        ],
      }),
    /disagree/
  );
});

test('computeReflexBehaviorRootV1 validates manifest shape and dense string arrays', () => {
  assert.throws(() => computeReflexBehaviorRootV1(null), /must be an object/);
  const sparse = new Array(1);
  assert.throws(
    () =>
      computeReflexBehaviorRootV1({
        atomIds: sparse,
        bundleIds: [],
        projectionIds: [],
        sourceIds: [],
      }),
    /atomIds must be an array of strings/
  );
});

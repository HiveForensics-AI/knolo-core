import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '@knolo/core';
import {
  buildReflexImageV1,
  computeReflexBehaviorRootV1,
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

function rawReflexImageBytes(atoms) {
  const atomObjects = atoms.map((atom) => {
    const bytes = canonicalCbor(atom);
    const meta = {
      reflex_namespace: 'support',
      reflex_role: 'atom',
      reflex_schema: REFLEX_SCHEMA_VERSIONS.atom,
      reflex_type: atom.type,
    };
    const id = digestDomain(
      'object',
      canonicalCbor({ kind: 'metadata', bytes, meta })
    );
    return { kind: 'metadata', bytes, meta, id };
  });
  const manifest = {
    schema: REFLEX_SCHEMA_VERSIONS.manifest,
    atomIds: atomObjects.map(({ id }) => id),
    bundleIds: [],
    projectionIds: [],
    sourceIds: [],
    profileIds: [],
    evaluationIds: [],
    behaviorRoot: '',
  };
  manifest.behaviorRoot = computeReflexBehaviorRootV1(manifest);
  const manifestBytes = canonicalCbor(manifest);
  const manifestMeta = {
    reflex_namespace: 'support',
    reflex_role: 'manifest',
    reflex_schema: REFLEX_SCHEMA_VERSIONS.manifest,
  };
  return createKnowledgeImageV5({
    actor: 'knolo-reflex-compiler-v1',
    objects: [
      ...atomObjects.map(({ kind, bytes, meta }) => ({ kind, bytes, meta })),
      { kind: 'metadata', bytes: manifestBytes, meta: manifestMeta },
    ],
  }).bytes;
}

test('verifyReflexImageV1 rejects self-conflicts and contradictory require/conflict relations', () => {
  const selfConflictBytes = rawReflexImageBytes([
    makeAtom('support.self', { conflicts: ['support.self'] }),
  ]);
  assert.throws(
    () => verifyReflexImageV1(selfConflictBytes),
    /cannot conflict with itself/
  );

  const contradictoryBytes = rawReflexImageBytes([
    makeAtom('support.target'),
    makeAtom('support.both', {
      requires: ['support.target'],
      conflicts: ['support.target'],
    }),
  ]);
  assert.throws(
    () => verifyReflexImageV1(contradictoryBytes),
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

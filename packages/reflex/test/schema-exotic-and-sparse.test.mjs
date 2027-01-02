import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REFLEX_SCHEMA_VERSIONS,
  validateReflexAtomV1,
  validateReflexManifestV1,
} from '../dist/index.js';

const DIGEST = 'sha256-' + 'a'.repeat(64);

test('validateReflexManifestV1 and validateReflexAtomV1 reject exotic built-ins and sparse arrays', () => {
  const manifest = {
    schema: REFLEX_SCHEMA_VERSIONS.manifest,
    behaviorRoot: DIGEST,
    atomIds: [DIGEST],
    bundleIds: [],
    projectionIds: [],
    sourceIds: [],
    profileIds: [],
    evaluationIds: [],
  };
  validateReflexManifestV1(manifest);

  const exoticManifest = new Date();
  Object.setPrototypeOf(exoticManifest, Object.prototype);
  Object.assign(exoticManifest, manifest);
  assert.throws(() => validateReflexManifestV1(exoticManifest));

  const sparseIds = [DIGEST, ,];
  assert.throws(() =>
    validateReflexManifestV1({ ...manifest, atomIds: sparseIds })
  );

  const atom = {
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'fact',
    key: 'demo.fact',
    scope: { namespace: 'demo' },
    requires: [],
    conflicts: [],
    sourceIds: [DIGEST],
    body: { text: 'ok' },
  };
  validateReflexAtomV1(atom);

  const sparseRequires = ['demo.other', ,];
  assert.throws(() =>
    validateReflexAtomV1({ ...atom, requires: sparseRequires })
  );

  const exoticBody = new Map();
  Object.setPrototypeOf(exoticBody, Object.prototype);
  assert.throws(() => validateReflexAtomV1({ ...atom, body: exoticBody }));
});

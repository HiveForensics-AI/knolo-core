import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REFLEX_RENDERER_V1,
  REFLEX_SCHEMA_VERSIONS,
  validateReflexAtomV1,
  validateReflexBundleV1,
  validateReflexManifestV1,
  validateReflexOutputSchemaV1,
} from '../dist/index.js';

const DIGEST = 'sha256-' + 'a'.repeat(64);

function validManifest() {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.manifest,
    behaviorRoot: DIGEST,
    atomIds: [DIGEST],
    bundleIds: [],
    projectionIds: [],
    sourceIds: [],
    profileIds: [],
    evaluationIds: [],
  };
}

function validAtom() {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'policy.refund',
    scope: { namespace: 'support', requiredInputs: ['orderId'] },
    requires: [],
    conflicts: [],
    sourceIds: [DIGEST],
    body: { text: 'Allow refund' },
  };
}

function validBundle() {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'support.refund',
    namespace: 'support',
    requiredAtomIds: [DIGEST],
    outputSchema: { type: 'object', required: ['decision'] },
    renderer: REFLEX_RENDERER_V1,
  };
}

test('Reflex schema validators reject sparse arrays with holes', () => {
  const sparseDigests = new Array(2);
  sparseDigests[1] = DIGEST;
  assert.throws(
    () =>
      validateReflexManifestV1({ ...validManifest(), atomIds: sparseDigests }),
    /Invalid Reflex manifest IDs/
  );
  assert.throws(
    () => validateReflexAtomV1({ ...validAtom(), sourceIds: sparseDigests }),
    /Invalid Reflex atom sourceIds/
  );
  assert.throws(
    () => validateReflexAtomV1({ ...validAtom(), requires: sparseDigests }),
    /Invalid Reflex atom requires/
  );
  const sparseInputs = new Array(2);
  sparseInputs[1] = 'orderId';
  assert.throws(
    () =>
      validateReflexAtomV1({
        ...validAtom(),
        scope: { namespace: 'support', requiredInputs: sparseInputs },
      }),
    /Invalid Reflex atom requiredInputs/
  );
  assert.throws(
    () =>
      validateReflexBundleV1({
        ...validBundle(),
        requiredAtomIds: sparseDigests,
      }),
    /Invalid Reflex bundle requiredAtomIds/
  );
  const sparseReq = new Array(2);
  sparseReq[1] = 'decision';
  assert.throws(
    () => validateReflexOutputSchemaV1({ type: 'object', required: sparseReq }),
    /Invalid Reflex output schema required fields/
  );
});

test('Reflex schema validators require own properties and guard non-object output schemas', () => {
  assert.throws(
    () => validateReflexManifestV1(Object.create(validManifest())),
    /Invalid Reflex manifest schema/
  );
  assert.throws(
    () => validateReflexAtomV1(Object.create(validAtom())),
    /Invalid Reflex atom schema/
  );
  assert.throws(
    () => validateReflexBundleV1(Object.create(validBundle())),
    /Invalid Reflex bundle schema/
  );
  assert.throws(
    () => validateReflexOutputSchemaV1(null),
    /Invalid Reflex output schema/
  );
  assert.throws(
    () => validateReflexOutputSchemaV1([]),
    /Invalid Reflex output schema/
  );

  // Valid schemas still pass (including null-prototype records)
  validateReflexManifestV1(validManifest());
  validateReflexManifestV1(Object.assign(Object.create(null), validManifest()));
  validateReflexAtomV1(validAtom());
  validateReflexBundleV1(validBundle());
  validateReflexOutputSchemaV1({ type: 'object', required: ['decision'] });

  // Stripped-prototype exotic objects and revoked Proxies fail closed
  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, Object.prototype);
  const strippedRegistry = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(strippedRegistry, Object.prototype);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const bad of [strippedWeakRef, strippedRegistry, revoked.proxy]) {
    assert.throws(
      () => validateReflexManifestV1(bad),
      /Invalid Reflex manifest schema/
    );
    assert.throws(
      () => validateReflexOutputSchemaV1(bad),
      /Invalid Reflex output schema/
    );
  }
});

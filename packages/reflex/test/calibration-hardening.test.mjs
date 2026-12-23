import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const SPLIT_DIGEST = `sha256-${'a'.repeat(64)}`;

function makeObservations(count = 8, overrides = {}) {
  return Array.from({ length: count }, (_, index) => ({
    schema: 'knolo.reflex.ablation-observation/v1',
    id: `obs-${index + 1}`,
    modelId: 'm1',
    modelRevision: 'rev-1',
    family: 'support',
    queryId: `q-${index + 1}`,
    datasetSplit: 'calibration',
    atomIds: index % 2 === 0 ? ['a1'] : ['a2'],
    success: index % 2 === 0,
    ...overrides,
  }));
}

function makeConfig(overrides = {}) {
  return {
    modelId: 'm1',
    modelRevision: 'rev-1',
    family: 'support',
    candidateAtomIds: ['a1', 'a2'],
    datasetSplitDigest: SPLIT_DIGEST,
    ...overrides,
  };
}

test('calibrateReflexCapabilityV1 reads config and observation fields once to close digest and two-class TOCTOU', () => {
  const baseObs = makeObservations(8);
  const baseline = calibrateReflexCapabilityV1(baseObs, makeConfig());

  let modelIdReads = 0;
  let l2Reads = 0;
  const toctouConfig = makeConfig();
  delete toctouConfig.modelId;
  Object.defineProperty(toctouConfig, 'modelId', {
    enumerable: true,
    get() {
      modelIdReads += 1;
      return modelIdReads === 1 ? 'm1' : 'tampered-model';
    },
  });
  Object.defineProperty(toctouConfig, 'l2', {
    enumerable: true,
    get() {
      l2Reads += 1;
      return l2Reads === 1 ? 0.01 : 999;
    },
  });

  const fromToctouConfig = calibrateReflexCapabilityV1(baseObs, toctouConfig);
  assert.equal(modelIdReads, 1);
  assert.equal(l2Reads, 1);
  assert.equal(fromToctouConfig.modelId, 'm1');
  assert.equal(fromToctouConfig.calibrationDigest, baseline.calibrationDigest);

  // Getter on obs[0].success trying to flip from false (for two-class check) to true (for labels).
  const allSuccess = makeObservations(8, { success: true });
  let successReads = 0;
  delete allSuccess[0].success;
  Object.defineProperty(allSuccess[0], 'success', {
    enumerable: true,
    get() {
      successReads += 1;
      return successReads === 1 ? false : true;
    },
  });
  const fitted = calibrateReflexCapabilityV1(allSuccess, makeConfig());
  assert.equal(successReads, 1);
  assert.equal(fitted.successes, 7);
});

test('calibrateReflexCapabilityV1 ignores inherited optional config and observation fields', () => {
  const fourObs = makeObservations(4);
  const inheritedMinConfig = Object.assign(
    Object.create({ minObservations: 2 }),
    makeConfig()
  );
  assert.throws(
    () => calibrateReflexCapabilityV1(fourObs, inheritedMinConfig),
    /requires at least 8 observations/
  );

  // Inherited bad optional observation flag/metric on prototype must not leak into validation.
  const obsWithInherited = makeObservations(8).map((obs) =>
    Object.assign(
      Object.create({ policyViolation: 'not-bool', latencyMs: -5 }),
      obs
    )
  );
  const res = calibrateReflexCapabilityV1(obsWithInherited, makeConfig());
  assert.equal(res.observations, 8);
});

test('normalizePairs preserves distinct interaction pairs whose atom IDs contain NUL bytes', () => {
  const obs = makeObservations(8, { atomIds: ['a\0b', 'c'] }).map((o, i) => ({
    ...o,
    atomIds: i % 2 === 0 ? ['a\0b', 'c'] : ['a', 'b\0c'],
    success: i % 2 === 0,
  }));
  const res = calibrateReflexCapabilityV1(obs, {
    ...makeConfig(),
    candidateAtomIds: ['a\0b', 'c', 'a', 'b\0c'],
    interactionAtomPairs: [
      ['a\0b', 'c'],
      ['a', 'b\0c'],
    ],
  });
  const interactions = res.features.filter((f) => f.kind === 'interaction');
  assert.equal(interactions.length, 2);
});

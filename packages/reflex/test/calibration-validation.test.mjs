import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const splitDigest =
  'sha256-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function makeConfig(overrides = {}) {
  return {
    modelId: 'gemma4:e2b',
    modelRevision: 'gemma4:e2b',
    family: 'recovery',
    candidateAtomIds: ['atom-a', 'atom-b'],
    datasetSplitDigest: splitDigest,
    minObservations: 2,
    ...overrides,
  };
}

function makeObservation(id, atomIds, success, overrides = {}) {
  return {
    schema: 'knolo.reflex.ablation-observation/v1',
    id,
    modelId: 'gemma4:e2b',
    modelRevision: 'gemma4:e2b',
    family: 'recovery',
    queryId: `q-${id}`,
    datasetSplit: 'calibration',
    atomIds,
    success,
    ...overrides,
  };
}

test('rejects malformed calibration config fields, non-string digests, unsafe integers, and bad interaction pairs', () => {
  const validObs = [
    makeObservation('obs-1', ['atom-a'], true),
    makeObservation('obs-2', [], false),
  ];

  assert.throws(
    () => calibrateReflexCapabilityV1(validObs, null),
    /Calibration config must be an object/
  );
  assert.throws(
    () => calibrateReflexCapabilityV1(validObs, []),
    /Calibration config must be an object/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        validObs,
        makeConfig({ candidateAtomIds: ['atom-a', '   '] })
      ),
    /candidateAtomIds are required/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        validObs,
        makeConfig({ candidateAtomIds: ['atom-a', 123] })
      ),
    /candidateAtomIds are required/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        validObs,
        makeConfig({ datasetSplitDigest: { toString: () => splitDigest } })
      ),
    /datasetSplitDigest must be a digest/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        validObs,
        makeConfig({ maxIterations: 1e30 })
      ),
    /positive safe integer/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        validObs,
        makeConfig({ interactionAtomPairs: 'atom-a,atom-b' })
      ),
    /interactionAtomPairs must be atom ID pairs/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        validObs,
        makeConfig({ interactionAtomPairs: [['atom-a']] })
      ),
    /interactionAtomPairs must be atom ID pairs/
  );
});

test('validates observations before sorting and rejects null, array, inherited schema, blank atoms, and non-boolean flags', () => {
  const config = makeConfig();
  const good = makeObservation('obs-1', ['atom-a'], true);

  assert.throws(
    () => calibrateReflexCapabilityV1([good, null], config),
    /Invalid Reflex ablation observation schema/
  );
  assert.throws(
    () => calibrateReflexCapabilityV1([good, []], config),
    /Invalid Reflex ablation observation schema/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        [good, makeObservation(123, [], false)],
        config
      ),
    /Ablation observation id is required/
  );
  const inheritedSchema = Object.assign(
    Object.create({ schema: 'knolo.reflex.ablation-observation/v1' }),
    {
      id: 'obs-2',
      modelId: 'gemma4:e2b',
      modelRevision: 'gemma4:e2b',
      family: 'recovery',
      queryId: 'q-2',
      datasetSplit: 'calibration',
      atomIds: [],
      success: false,
    }
  );
  assert.throws(
    () => calibrateReflexCapabilityV1([good, inheritedSchema], config),
    /Invalid Reflex ablation observation schema/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        [good, makeObservation('obs-2', ['  '], false)],
        config
      ),
    /Invalid ablation atom IDs/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        [good, makeObservation('obs-2', [], false, { policyViolation: 'no' })],
        config
      ),
    /Invalid ablation flag policyViolation/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        [good, makeObservation('obs-2', [], false, { schemaValid: 1 })],
        config
      ),
    /Invalid ablation flag schemaValid/
  );

  // Valid observations with explicit boolean flags still fit cleanly.
  const ok = calibrateReflexCapabilityV1(
    [
      makeObservation('obs-2', [], false, {
        policyViolation: false,
        schemaValid: true,
      }),
      makeObservation('obs-1', ['atom-a'], true, {
        policyViolation: false,
        schemaValid: true,
      }),
    ],
    config
  );
  assert.equal(ok.observations, 2);
  assert.equal(ok.successes, 1);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const SPLIT_DIGEST = `sha256-${'c'.repeat(64)}`;

function makeObs(id, atomIds, success) {
  return {
    schema: 'knolo.reflex.ablation-observation/v1',
    id,
    modelId: 'm1',
    modelRevision: 'rev-1',
    family: 'support',
    queryId: `q-${id}`,
    datasetSplit: 'calibration',
    atomIds,
    success,
  };
}

function makeConfig(overrides = {}) {
  return {
    modelId: 'm1',
    modelRevision: 'rev-1',
    family: 'support',
    candidateAtomIds: ['atom-a', 'atom-b'],
    datasetSplitDigest: SPLIT_DIGEST,
    minObservations: 4,
    ...overrides,
  };
}

test('calibrateReflexCapabilityV1 fails closed on singular Hessians from unobserved or collinear atoms when l2 is 0', () => {
  const unobservedObs = [
    makeObs('obs-1', ['atom-a'], true),
    makeObs('obs-2', ['atom-a'], true),
    makeObs('obs-3', [], false),
    makeObs('obs-4', [], false),
  ];
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        unobservedObs,
        makeConfig({ candidateAtomIds: ['atom-a', 'atom-unseen'], l2: 0 })
      ),
    /Calibration Hessian is singular or ill-conditioned; increase l2 or remove collinear\/unobserved atoms\./
  );

  // Collinear pair: atom-a and atom-b always appear together (rank-deficient with l2 = 0).
  const collinearObs = [
    makeObs('obs-1', ['atom-a', 'atom-b'], true),
    makeObs('obs-2', ['atom-a', 'atom-b'], false),
    makeObs('obs-3', [], true),
    makeObs('obs-4', [], false),
  ];
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        collinearObs,
        makeConfig({ candidateAtomIds: ['atom-a', 'atom-b'], l2: 0 })
      ),
    /Calibration Hessian is singular or ill-conditioned/
  );

  // Complementary atoms: atom-a + atom-b == 1 (collinear with intercept) when l2 = 0.
  const complementaryObs = [
    makeObs('obs-1', ['atom-a'], true),
    makeObs('obs-2', ['atom-a'], true),
    makeObs('obs-3', ['atom-b'], false),
    makeObs('obs-4', ['atom-b'], false),
  ];
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        complementaryObs,
        makeConfig({ candidateAtomIds: ['atom-a', 'atom-b'], l2: 0 })
      ),
    /Calibration Hessian is singular or ill-conditioned/
  );

  // With positive l2, the same collinear design is well-conditioned and deterministic.
  const regularized = calibrateReflexCapabilityV1(
    collinearObs,
    makeConfig({ candidateAtomIds: ['atom-a', 'atom-b'], l2: 0.1 })
  );
  for (const feature of regularized.features) {
    assert.equal(Number.isFinite(feature.coefficient), true);
    assert.equal(Number.isFinite(feature.standardError), true);
    assert.ok(feature.standardError > 0);
  }
});

test('calibrateReflexCapabilityV1 computes standard errors from post-update Hessian on maxIterations: 1', () => {
  const obs = [];
  for (let i = 0; i < 6; i += 1) {
    obs.push(makeObs(`obs-0-${i}`, [], false));
    obs.push(makeObs(`obs-1-${i}`, ['atom-a'], true));
  }
  const l2 = 0.01;
  const result = calibrateReflexCapabilityV1(
    obs,
    makeConfig({
      candidateAtomIds: ['atom-a'],
      l2,
      maxIterations: 1,
      convergenceTolerance: 1e-12,
    })
  );
  assert.equal(result.iterations, 1);
  assert.equal(result.converged, false);

  const w0 = result.features[0].coefficient;
  const w1 = result.features[1].coefficient;
  const sig = (z) => 1 / (1 + Math.exp(-z));
  const v0 = Math.max(sig(w0) * (1 - sig(w0)), 1e-8);
  const v1 = Math.max(sig(w0 + w1) * (1 - sig(w0 + w1)), 1e-8);
  const h00 = 6 * v0 + 6 * v1;
  const h01 = 6 * v1;
  const h11 = 6 * v1 + l2;
  const det = h00 * h11 - h01 * h01;
  const expectedSe0 = Math.sqrt(h11 / det);
  const expectedSe1 = Math.sqrt(h00 / det);

  assert.ok(Math.abs(result.features[0].standardError - expectedSe0) < 1e-12);
  assert.ok(Math.abs(result.features[1].standardError - expectedSe1) < 1e-12);

  // Confirm pre-update Hessian SE at w=[0,0] would have differed drastically (>30%).
  const staleH00 = 12 * 0.25;
  const staleH01 = 6 * 0.25;
  const staleH11 = 6 * 0.25 + l2;
  const staleDet = staleH00 * staleH11 - staleH01 * staleH01;
  const staleSe1 = Math.sqrt(staleH00 / staleDet);
  assert.ok(Math.abs(expectedSe1 - staleSe1) / staleSe1 > 0.3);
});

test('calibrateReflexCapabilityV1 normalizes -0 weights and emits finite standard errors', () => {
  // Perfectly symmetric observations drive both intercept and atom weight to 0.
  const symmetricObs = [
    makeObs('obs-1', [], true),
    makeObs('obs-2', [], false),
    makeObs('obs-3', ['atom-a'], true),
    makeObs('obs-4', ['atom-a'], false),
  ];
  const result = calibrateReflexCapabilityV1(
    symmetricObs,
    makeConfig({ candidateAtomIds: ['atom-a'], l2: 0.01 })
  );
  for (const feature of result.features) {
    assert.equal(Number.isFinite(feature.coefficient), true);
    assert.equal(Number.isFinite(feature.standardError), true);
    assert.equal(Object.is(feature.coefficient, -0), false);
    assert.equal(Object.is(feature.standardError, -0), false);
  }
});

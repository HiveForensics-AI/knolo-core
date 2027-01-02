import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const SPLIT_DIGEST = `sha256-${'a'.repeat(64)}`;

function makeCalibrationDataset(obsCount, atomCount, pairCount) {
  const candidateAtomIds = Array.from(
    { length: atomCount },
    (_, i) => `atom-${String(i).padStart(2, '0')}`
  );
  const interactionAtomPairs = [];
  for (
    let i = 0;
    i < atomCount && interactionAtomPairs.length < pairCount;
    i += 1
  ) {
    for (
      let j = i + 1;
      j < atomCount && interactionAtomPairs.length < pairCount;
      j += 1
    ) {
      interactionAtomPairs.push([candidateAtomIds[i], candidateAtomIds[j]]);
    }
  }
  const observations = [];
  for (let i = 0; i < obsCount; i += 1) {
    const a = i % atomCount;
    const b = (i * 7 + 3) % atomCount;
    const c = (i * 13 + 5) % atomCount;
    const d = (i * 17 + 11) % atomCount;
    const set = new Set([
      candidateAtomIds[a],
      candidateAtomIds[b],
      candidateAtomIds[c],
    ]);
    if (i % 2 === 0) set.add(candidateAtomIds[d]);
    const half = atomCount / 2;
    const score =
      (a < half ? 0.6 : -0.6) +
      (b < half ? 0.4 : -0.4) +
      (c % 3 === 0 ? 0.5 : -0.3) +
      (i % 2 === 0 ? 0.2 : -0.2);
    observations.push({
      schema: 'knolo.reflex.ablation-observation/v1',
      id: `obs-${String(obsCount - i).padStart(5, '0')}`,
      modelId: 'model-test',
      modelRevision: 'rev-1',
      family: 'json-routing',
      queryId: `q-${i % 100}`,
      datasetSplit: 'calibration',
      atomIds: [...set],
      success: score > 0,
    });
  }
  return {
    observations,
    config: {
      modelId: 'model-test',
      modelRevision: 'rev-1',
      family: 'json-routing',
      candidateAtomIds: candidateAtomIds.slice().reverse(),
      interactionAtomPairs,
      datasetSplitDigest: SPLIT_DIGEST,
      l2: 0.1,
      maxIterations: 25,
    },
  };
}

test('calibrateReflexCapabilityV1 preserves deterministic digests with unsorted atoms, duplicate interactions, and non-ASCII IDs', () => {
  const atoms = ['z-atom', '\u5e22-atom', 'a-atom', '\u5e23-atom'];
  const observations = Array.from({ length: 24 }, (_, i) => ({
    schema: 'knolo.reflex.ablation-observation/v1',
    id:
      i % 2 === 0
        ? `obs-\u5e22-${String(24 - i).padStart(2, '0')}`
        : `obs-a-${String(i).padStart(2, '0')}`,
    modelId: 'm1',
    modelRevision: 'r1',
    family: 'routing',
    queryId: `q-${i}`,
    datasetSplit: 'calibration',
    atomIds:
      i % 4 === 0
        ? ['z-atom', '\u5e22-atom']
        : i % 4 === 1
          ? ['a-atom', '\u5e23-atom']
          : i % 4 === 2
            ? ['\u5e22-atom', 'a-atom']
            : [],
    success: i % 3 !== 0,
  }));

  const first = calibrateReflexCapabilityV1(observations, {
    modelId: 'm1',
    modelRevision: 'r1',
    family: 'routing',
    candidateAtomIds: atoms,
    interactionAtomPairs: [
      ['z-atom', '\u5e22-atom'],
      ['\u5e22-atom', 'z-atom'],
      ['\u5e23-atom', 'a-atom'],
    ],
    datasetSplitDigest: SPLIT_DIGEST,
    l2: 0.05,
  });

  const reordered = calibrateReflexCapabilityV1(
    observations.slice().reverse(),
    {
      modelId: 'm1',
      modelRevision: 'r1',
      family: 'routing',
      candidateAtomIds: ['a-atom', 'z-atom', '\u5e22-atom', '\u5e23-atom'],
      interactionAtomPairs: [
        ['a-atom', '\u5e23-atom'],
        ['z-atom', '\u5e22-atom'],
      ],
      datasetSplitDigest: SPLIT_DIGEST,
      l2: 0.05,
    }
  );

  assert.deepEqual(first, reordered);
  assert.deepEqual(first.candidateAtomIds, [
    'a-atom',
    'z-atom',
    '\u5e22-atom',
    '\u5e23-atom',
  ]);
  assert.equal(first.features.length, 1 + 4 + 2);
  assert.equal(first.converged, true);
});

test('calibrateReflexCapabilityV1 scales cleanly across 2000 observations and 80 interaction pairs', () => {
  const { observations, config } = makeCalibrationDataset(2000, 20, 80);
  const start = performance.now();
  const result = calibrateReflexCapabilityV1(observations, config);
  const elapsedMs = performance.now() - start;

  assert.equal(result.observations, 2000);
  assert.equal(result.features.length, 101);
  assert.equal(result.converged, true);
  assert.ok(result.coefficientDigest.startsWith('sha256-'));
  assert.ok(result.calibrationDigest.startsWith('sha256-'));
  assert.ok(
    elapsedMs < 2000,
    `expected large calibration to finish quickly, took ${elapsedMs.toFixed(1)}ms`
  );
});

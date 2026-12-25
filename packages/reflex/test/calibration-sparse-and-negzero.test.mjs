import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const DIGEST = `sha256-${'a'.repeat(64)}`;
const obs = (i, extra = {}) => ({
  schema: 'knolo.reflex.ablation-observation/v1',
  id: `o-${i}`,
  modelId: 'm1',
  modelRevision: 'r1',
  family: 'f1',
  queryId: `q-${i}`,
  datasetSplit: 'calibration',
  atomIds: [i % 2 === 0 ? 'a' : 'b'],
  success: i % 2 === 0,
  ...extra,
});
const cfg = (extra = {}) => ({
  modelId: 'm1',
  modelRevision: 'r1',
  family: 'f1',
  candidateAtomIds: ['a', 'b'],
  datasetSplitDigest: DIGEST,
  ...extra,
});

test('calibration rejects sparse arrays, -0 l2/metrics, and inherited fields', () => {
  const base = Array.from({ length: 8 }, (_, i) => obs(i));
  const sparse = ['a'];
  sparse.length = 2;
  const pairs = [];
  pairs.length = 1;
  const proto = Object.assign(Object.create({ datasetSplitDigest: DIGEST }), {
    modelId: 'm1',
    modelRevision: 'r1',
    family: 'f1',
    candidateAtomIds: ['a', 'b'],
  });
  const cases = [
    [[obs(0, { atomIds: sparse }), ...base.slice(1)], cfg(), /atom IDs/],
    [base, cfg({ candidateAtomIds: sparse }), /candidateAtomIds/],
    [base, cfg({ interactionAtomPairs: pairs }), /interactionAtomPairs/],
    [base, cfg({ l2: -0 }), /l2 must be/],
    [[obs(0, { latencyMs: -0 }), ...base.slice(1)], cfg(), /metric latencyMs/],
    [base, proto, /datasetSplitDigest/],
  ];
  for (const [o, c, re] of cases)
    assert.throws(() => calibrateReflexCapabilityV1(o, c), re);
});

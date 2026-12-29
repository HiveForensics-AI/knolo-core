// SPDX-License-Identifier: Apache-2.0
const old = {
  model: 'synthetic-blue',
  revision: 'rev-1',
  dimensions: 3,
  normalization: 'unit',
  metric: 'cosine',
  inputFormat: 'query-doc-v1',
};
const target = { ...old, model: 'synthetic-green', revision: 'rev-2' };
const records = [
  { id: 'doc-a', version: '2' },
  { id: 'doc-b', version: '1' },
];
function route(name, contract) {
  return {
    generation: name,
    queryGeneration: name,
    indexContract: { ...contract },
    queryContract: { ...contract },
    encoderAvailable: true,
    watermark: 42,
    rows: records.map((record) => ({ ...record, contract: { ...contract } })),
  };
}
function baseline() {
  return {
    source: { barrier: 42, records: structuredClone(records) },
    previousContract: { ...old },
    targetContract: { ...target },
    candidate: route('green', target),
    rollback: route('blue', old),
    atomicRouteSwitch: true,
    rollbackDrillPassed: true,
  };
}
const cases = [
  ['complete', (m) => m, [], 'eligible-for-quality-gates'],
  [
    'same-dimension-other-model',
    (m) => {
      m.candidate.rows[0].contract = { ...old };
    },
    ['contract-identity'],
  ],
  [
    'equal-count-missing-and-deleted',
    (m) => {
      m.candidate.rows[1].id = 'deleted-doc';
    },
    ['inventory-barrier'],
  ],
  [
    'stale-version',
    (m) => {
      m.candidate.rows[0].version = '1';
    },
    ['inventory-barrier'],
  ],
  [
    'duplicate-record',
    (m) => {
      m.candidate.rows[1] = { ...m.candidate.rows[0] };
    },
    ['inventory-barrier'],
  ],
  [
    'unapplied-events',
    (m) => {
      m.candidate.watermark = 41;
    },
    ['inventory-barrier'],
  ],
  [
    'cross-wired-shadow',
    (m) => {
      m.candidate.queryGeneration = 'blue';
    },
    ['atomic-routing'],
  ],
  [
    'same-dimension-wrong-query-metric',
    (m) => {
      m.candidate.queryContract.metric = 'dot';
    },
    ['contract-identity'],
  ],
  [
    'same-dimension-wrong-input-format',
    (m) => {
      m.candidate.queryContract.inputFormat = 'query-doc-v0';
    },
    ['contract-identity'],
  ],
  [
    'stale-rollback',
    (m) => {
      m.rollback.watermark = 40;
      m.rollbackDrillPassed = false;
    },
    ['reversible-cutover'],
  ],
  [
    'missing-old-encoder',
    (m) => {
      m.rollback.encoderAvailable = false;
    },
    ['reversible-cutover'],
  ],
  [
    'shared-generation',
    (m) => {
      m.rollback.generation = 'green';
      m.rollback.queryGeneration = 'green';
    },
    ['atomic-routing'],
  ],
  [
    'non-atomic-switch',
    (m) => {
      m.atomicRouteSwitch = false;
    },
    ['atomic-routing'],
  ],
  [
    'missing-candidate-evidence',
    (m) => {
      delete m.candidate;
    },
    ['atomic-routing', 'contract-identity', 'inventory-barrier'],
  ],
  [
    'missing-source-evidence',
    (m) => {
      delete m.source;
    },
    ['inventory-barrier', 'reversible-cutover'],
  ],
];
export function scenarios() {
  return cases.map(([name, alter, gates, status = 'blocked']) => {
    const manifest = baseline();
    alter(manifest);
    return { name, manifest, gates, status };
  });
}

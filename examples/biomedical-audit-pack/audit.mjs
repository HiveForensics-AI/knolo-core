// SPDX-License-Identifier: Apache-2.0
// Two narrow, transparent study-design checks; not a clinical validation tool.
export function auditDesign(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Expected a non-empty sample manifest');
  }
  const donors = new Map();
  const batches = new Map();
  const splits = new Set();
  const runs = new Set();
  for (const row of rows) {
    for (const name of ['run', 'donor', 'outcome', 'batch', 'split']) {
      if (typeof row[name] !== 'string' || !row[name].trim()) {
        throw new Error('Missing ' + name);
      }
    }
    if (!['train', 'test'].includes(row.split))
      throw new Error('Unknown split');
    if (!['case', 'control'].includes(row.outcome))
      throw new Error('Unknown outcome');
    if (runs.has(row.run)) throw new Error('Duplicate run ID');
    runs.add(row.run);
    splits.add(row.split);
    const donor = donors.get(row.donor) ?? {
      outcome: row.outcome,
      splits: new Set(),
    };
    if (donor.outcome !== row.outcome)
      throw new Error('Inconsistent donor outcome');
    donor.splits.add(row.split);
    donors.set(row.donor, donor);
    const groups = batches.get(row.batch) ?? new Set();
    groups.add(row.outcome);
    batches.set(row.batch, groups);
  }
  if (splits.size !== 2) throw new Error('Both splits are required');
  if (new Set([...donors.values()].map((x) => x.outcome)).size !== 2) {
    throw new Error('Both outcomes are required');
  }
  const overlappingDonors = [...donors.entries()]
    .filter(([, donor]) => donor.splits.size > 1)
    .map(([id]) => id)
    .sort();
  const mixedBatches = [...batches.entries()]
    .filter(([, outcomes]) => outcomes.size > 1)
    .map(([id]) => id)
    .sort();
  // Only complete confounding is detectable here. Partial imbalance requires
  // additional modeling and inspection, even when no flag is returned.
  const perfectBatchConfounding = mixedBatches.length === 0;
  return {
    donorCount: donors.size,
    runCount: runs.size,
    overlappingDonors,
    mixedBatches,
    perfectBatchConfounding,
    decision:
      overlappingDonors.length || perfectBatchConfounding
        ? 'ABSTAIN'
        : 'NO_FLAGS_IN_SCOPE',
  };
}

// Synthetic manifest, no experimental or patient data.
export function exampleManifest({ leak = true, confound = true } = {}) {
  return Array.from({ length: 24 }, (_, i) =>
    [0, 1].map((j) => ({
      run: 'R' + i + '-' + j,
      donor: 'D' + String(i + 1).padStart(2, '0'),
      outcome: i < 12 ? 'case' : 'control',
      batch: confound ? (i < 12 ? 'A' : 'B') : i % 2 ? 'A' : 'B',
      split: (leak ? j : i % 2) === 0 ? 'train' : 'test',
    }))
  ).flat();
}

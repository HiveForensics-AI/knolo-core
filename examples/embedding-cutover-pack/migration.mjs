// SPDX-License-Identifier: Apache-2.0
// Evaluate migration evidence only; never change a real index or traffic route.
const fields = [
  'model',
  'revision',
  'dimensions',
  'normalization',
  'metric',
  'inputFormat',
];

function contractValid(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    fields.every((field) =>
      field === 'dimensions'
        ? Number.isSafeInteger(value[field]) && value[field] > 0
        : typeof value[field] === 'string' && value[field].trim() !== ''
    )
  );
}

function sameContract(a, b) {
  return (
    contractValid(a) &&
    contractValid(b) &&
    fields.every((field) => a[field] === b[field])
  );
}

const validRecord = (row) =>
  row &&
  typeof row.id === 'string' &&
  row.id.length > 0 &&
  typeof row.version === 'string' &&
  row.version.length > 0;

// The manifest describes a single authoritative source barrier. Evidence
// should be collected externally; accepting it does not attest its truth.
export function assess(manifest) {
  const blockers = [];
  const block = (gate, reason) => blockers.push({ gate, reason });
  const barrier = manifest?.source?.barrier;
  const source = manifest?.source?.records;
  const expected = new Map();
  if (
    !Number.isSafeInteger(barrier) ||
    barrier < 0 ||
    !Array.isArray(source) ||
    !source.length
  ) {
    block('inventory-barrier', 'missing source snapshot or barrier');
  } else {
    for (const record of source) {
      if (!validRecord(record) || expected.has(record.id)) {
        block('inventory-barrier', 'invalid or duplicate source document');
      } else expected.set(record.id, record.version);
    }
  }

  function checkRoute(route, contract, role) {
    const routingGate =
      role === 'rollback' ? 'reversible-cutover' : 'atomic-routing';
    const inventoryGate =
      role === 'rollback' ? 'reversible-cutover' : 'inventory-barrier';
    const contractGate =
      role === 'rollback' ? 'reversible-cutover' : 'contract-identity';
    if (
      !route ||
      typeof route.generation !== 'string' ||
      !route.generation ||
      route.queryGeneration !== route.generation ||
      route.encoderAvailable !== true
    ) {
      block(routingGate, role + ' route or encoder unavailable/mismatched');
    }
    if (
      !sameContract(route?.indexContract, contract) ||
      !sameContract(route?.queryContract, contract)
    ) {
      block(contractGate, role + ' query/index contract mismatch');
    }
    if (!Number.isSafeInteger(barrier) || route?.watermark !== barrier) {
      block(inventoryGate, role + ' watermark disagrees with source barrier');
    }
    if (!Array.isArray(route?.rows)) {
      block(inventoryGate, role + ' inventory missing');
      return;
    }
    const seen = new Set();
    for (const row of route.rows) {
      if (!validRecord(row)) {
        block(inventoryGate, role + ' inventory has invalid record');
        continue;
      }
      if (seen.has(row.id)) block(inventoryGate, role + ' duplicate ' + row.id);
      seen.add(row.id);
      if (!expected.has(row.id))
        block(inventoryGate, role + ' unexpected/deleted ' + row.id);
      else if (expected.get(row.id) !== row.version)
        block(inventoryGate, role + ' stale ' + row.id);
      if (!sameContract(row.contract, contract)) {
        block(contractGate, role + ' incompatible vector ' + row.id);
      }
    }
    for (const id of expected.keys()) {
      if (!seen.has(id)) block(inventoryGate, role + ' missing ' + id);
    }
  }

  checkRoute(manifest?.candidate, manifest?.targetContract, 'candidate');
  checkRoute(manifest?.rollback, manifest?.previousContract, 'rollback');

  if (
    manifest?.candidate?.generation === manifest?.rollback?.generation ||
    manifest?.atomicRouteSwitch !== true
  ) {
    block(
      'atomic-routing',
      'generations are not isolated or switch is not atomic'
    );
  }
  if (manifest?.rollbackDrillPassed !== true) {
    block('reversible-cutover', 'atomic rollback drill not evidenced');
  }
  return {
    status: blockers.length ? 'blocked' : 'eligible-for-quality-gates',
    blockers,
  };
}

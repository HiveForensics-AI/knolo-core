// Domain-specific join for this deliberately small synthetic ledger.
// A source passage is not a decision; only exact structured records join.
export async function traceLot(lot, lookup) {
  if (!/^LOT[A-Z0-9]+$/.test(lot)) throw new Error('Invalid lot identifier');
  const tracePattern =
    /^Trace record: lot (LOT[A-Z0-9]+); assembly (ASSEMBLY[A-Z0-9]+); units (\d+)\.$/gm;
  const dispatchPattern =
    /^Dispatch record: assembly (ASSEMBLY[A-Z0-9]+); shipment (DISPATCH[A-Z0-9]+); units (\d+)\.$/gm;
  const batches = new Map();
  for (const evidence of await lookup(lot)) {
    for (const [, recordedLot, assembly, count] of evidence.matchAll(
      tracePattern
    )) {
      if (recordedLot !== lot) continue;
      if (batches.has(assembly)) throw new Error('Duplicate assembly record');
      batches.set(assembly, countOf(count));
    }
  }
  const assemblies = [];
  const seenShipments = new Set();
  for (const [assembly, units] of [...batches].sort(([a], [b]) =>
    a.localeCompare(b, 'en')
  )) {
    const shipments = [];
    for (const evidence of await lookup(assembly)) {
      for (const [, recordedAssembly, shipment, count] of evidence.matchAll(
        dispatchPattern
      )) {
        if (recordedAssembly !== assembly) continue;
        if (seenShipments.has(shipment))
          throw new Error('Duplicate shipment record');
        seenShipments.add(shipment);
        shipments.push({ shipment, units: countOf(count) });
      }
    }
    shipments.sort((a, b) => a.shipment.localeCompare(b.shipment, 'en'));
    const dispatched = shipments.reduce((sum, row) => sum + row.units, 0);
    if (!Number.isSafeInteger(dispatched) || dispatched > units)
      throw new Error('Dispatch exceeds assembly count');
    assemblies.push({
      assembly,
      units,
      shipments,
      unaccountedUnits: units - dispatched,
    });
  }
  return {
    lot,
    status: assemblies.length ? 'records-found' : 'no-assembly-records',
    assemblies,
  };
}

function countOf(value) {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 1)
    throw new Error('Invalid unit count');
  return count;
}

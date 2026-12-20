// Read the small, explicit notice format in this example. The citation
// header comes from Box. Keep it attached to the full retrieved record.
export function readNotice(content, objectId) {
  const match =
    /^source: (.+)\nlocator: (.+)\n\n# Lakegate deadline for (North|South) (bids|visits)\n\nReference: (\w+)\n(?:Replaces: (\w+)\n)?Due: (\S+)\n/u.exec(
      content
    );
  if (!match) throw new Error('Unrecognized Lakegate notice');
  const [, source, locator, lot, event, ref, replaces, due] = match;
  return { source, locator, objectId, lot, event, ref, replaces, due };
}

// For one lot and event, follow the explicit chain from the original.
// An absent, branching or disconnected chain needs manual review.
export function effectiveDeadline(records, lot, event) {
  const refs = new Set();
  const successor = new Map();
  for (const record of records) {
    if (record.lot !== lot || record.event !== event) continue;
    if (refs.has(record.ref) || successor.has(record.replaces)) return;
    refs.add(record.ref);
    successor.set(record.replaces, record);
  }
  let current = successor.get(undefined); // the one original notice
  while (current && refs.delete(current.ref)) {
    const next = successor.get(current.ref);
    if (!next) return refs.size === 0 ? current : undefined;
    current = next;
  }
}

import assert from 'node:assert/strict';

// Check every possible whole-minute offset in these three historical examples.
// Formatting UTC instants in a named zone never has to guess a local offset.
function candidates(zone, local) {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    calendar: 'iso8601',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
  });
  const anchor = Date.parse(local + 'Z');
  assert.ok(
    Number.isFinite(anchor) &&
      new Date(anchor).toISOString() === local + ':00.000Z',
    `Invalid local minute: ${local}`
  );
  const matches = [];
  for (let offset = 14 * 60; offset >= -14 * 60; offset--) {
    const instant = new Date(anchor - offset * 60_000);
    const parts = Object.fromEntries(
      clock.formatToParts(instant).map(({ type, value }) => [type, value])
    );
    const { year, month, day, hour, minute } = parts;
    if (`${year}-${month}-${day}T${hour}:${minute}` === local) {
      matches.push(instant.toISOString().slice(0, 16) + 'Z');
    }
  }
  return matches;
}

// Use only the rows in the chunks named by a verified receipt.
export function readSchedule(chunks) {
  const rows = new Map();
  for (const { objectId, content } of chunks) {
    const zone = content.match(/local appointment in `([\w/]+)`/)?.[1];
    assert.ok(zone, `Missing time zone in ${objectId}`);
    const table = content.split('| --- | --- |')[1];
    assert.ok(table?.trim(), `Missing appointment table in ${objectId}`);
    for (const line of table.trim().split('\n')) {
      const parts = line.split('|').map((s) => s.trim());
      assert.equal(parts.length, 4, `Expected two columns in ${line}`);
      const [, local, choices] = parts;
      const key = `${zone} ${local}`;
      assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      const utc = choices === 'none' ? [] : choices.split(', ');
      assert.deepEqual(
        utc,
        candidates(zone, local),
        `Time zone disagreement for ${key}`
      );
      assert.ok(!rows.has(key), `Duplicate entry for ${key}`);
      rows.set(key, { objectId, utc });
    }
  }
  return rows;
}

export function resolveSlot(rows, zone, local, choice) {
  const row = rows.get(`${zone} ${local}`);
  if (!row) return { status: 'outside-pack' };
  const { utc, objectId } = row;
  if (!utc.length) return { status: 'ask-for-new-time', objectId };
  if (choice === undefined && utc.length > 1) {
    return { status: 'ask-which-occurrence', utc, objectId };
  }
  if (choice !== undefined && !utc.includes(choice)) {
    return { status: 'invalid-choice', utc, objectId };
  }
  return { status: 'resolved', instant: choice ?? utc[0], objectId };
}

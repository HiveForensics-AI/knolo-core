import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { MAX_FLIGHT_EVENT_BYTES, readEvents } from '../bin/flight.mjs';

const fixtureEvents = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../examples/flight-ops/events.json'
);

test('readEvents validates paths via readBounded without pre-stat TOCTOU', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-read-events-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  for (const badPath of ['', '   ', 'events\0.json', null, 123]) {
    assert.throws(() => readEvents(badPath), {
      message: /^FLIGHT_EVENTS_INVALID: KAR_INPUT_PATH_INVALID:/,
    });
  }

  assert.throws(() => readEvents(dir), {
    message: /^FLIGHT_EVENTS_INVALID: .* is not a file\.$/,
  });

  assert.throws(
    () => readEvents(path.join(dir, 'missing.json')),
    (err) => err && err.code === 'ENOENT'
  );

  const oversized = path.join(dir, 'oversized.json');
  writeFileSync(oversized, Buffer.alloc(MAX_FLIGHT_EVENT_BYTES + 1, 0x20));
  assert.throws(() => readEvents(oversized), {
    message: /^FLIGHT_EVENTS_TOO_LARGE:/,
  });

  const base = readFileSync(fixtureEvents);
  const exact = path.join(dir, 'exact.json');
  const padding = Buffer.alloc(MAX_FLIGHT_EVENT_BYTES - base.length, 0x20);
  writeFileSync(exact, Buffer.concat([base, padding]));
  const doc = readEvents(exact);
  assert.equal(doc.format, 'flight-events-1');

  const badUtf8 = path.join(dir, 'bad-utf8.json');
  writeFileSync(badUtf8, Buffer.from([0xff, 0xfe]));
  assert.throws(() => readEvents(badUtf8), {
    message: /^FLIGHT_EVENTS_INVALID:/,
  });
});

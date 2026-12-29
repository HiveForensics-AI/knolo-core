// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';

// This deliberately small timetable has one stop pair, no quoted fields,
// explicit service dates, and a UTC agency (no DST). It is not a GTFS parser.
const headers = {
  service: 'service_date,service_id',
  changes: 'service_date,service_id,exception_type',
  trips: 'trip_id,service_id,departure,arrival,pickup_type,drop_off_type',
};

function rows(card, name) {
  const lines = card.split('\n');
  const start = lines.indexOf(headers[name]);
  assert.ok(start >= 0 && lines.at(-1) === 'END ' + name, 'Incomplete ' + name);
  return lines.slice(start + 1, -1).map((line) => {
    const values = line.split(',');
    assert.equal(values.length, headers[name].split(',').length);
    return values;
  });
}

function instant(date, time) {
  assert.match(date, /^2027020[56]$/);
  assert.match(time, /^(?:[01]\d|2[0-9]):[0-5]\d:[0-5]\d$/);
  const [hours, minutes, seconds] = time.split(':').map(Number);
  // 24:12 on Friday is 00:12 on Saturday, still using Friday's service.
  return Date.UTC(2027, 1, Number(date.slice(6)), hours, minutes, seconds);
}

const iso = (millis) => new Date(millis).toISOString().replace('.000Z', 'Z');
const key = (day, service) => day + '/' + service;

export function departures(cards, ready, cutoff) {
  const active = new Set(
    rows(cards.service, 'service').map(([date, id]) => key(date, id))
  );
  const changes = rows(cards.changes, 'changes');
  for (const [date, id, operation] of changes) {
    assert.ok(operation === '1' || operation === '2');
    if (operation === '1') active.add(key(date, id));
    else active.delete(key(date, id));
  }

  const options = [];
  for (const [trip, id, leave, reach, pickup, dropoff] of rows(
    cards.trips,
    'trips'
  )) {
    if (pickup !== '0' || dropoff !== '0') continue;
    for (const service of active) {
      const [date, serviceId] = service.split('/');
      if (serviceId !== id) continue;
      const start = instant(date, leave);
      const end = instant(date, reach);
      assert.ok(start <= end);
      if (start < ready) continue;
      options.push({
        trip,
        service,
        departure: iso(start),
        arrival: iso(end),
        beforeCutoff: start < cutoff,
      });
    }
  }
  options.sort((a, b) => Date.parse(a.departure) - Date.parse(b.departure));
  return {
    first: options[0] ?? null,
    changes: changes.map((row) => row.join(',')),
  };
}

// Pass exactly the returned byte ranges from one verified bundle. A hit is
// not a licence to read the suffix of a card the agent never received.
export function decide(image, spans, ready, cutoff) {
  const cards = Object.create(null);
  const evidence = {};
  for (const { objectId, start, end } of spans) {
    const object = image.getObject(objectId);
    assert.equal(object?.kind, 'chunk');
    const matched = /^cards\/(trips|changes|service)\.txt$/.exec(
      object.meta.path
    );
    assert.ok(matched, 'Unexpected source');
    const name = matched[1];
    assert.ok(!(name in cards), 'Duplicate card');
    if (start !== 0 || end !== object.bytes.length)
      return { status: 'insufficient', reason: 'partial card' };
    cards[name] = new TextDecoder('utf-8', { fatal: true }).decode(
      object.bytes.subarray(start, end)
    );
    evidence[name] = objectId;
  }
  const missing = Object.keys(headers).filter((name) => !(name in cards));
  if (missing.length)
    return { status: 'insufficient', reason: 'missing ' + missing.join(', ') };
  return { status: 'complete', ...departures(cards, ready, cutoff), evidence };
}

export function explain(before, after) {
  assert.equal(before.edition, 'original');
  assert.equal(after.edition, 'correction');
  assert.equal(before.status, 'complete');
  assert.equal(after.status, 'complete');
  // Attribution to a calendar edit is only justified if both other cards agree.
  for (const name of ['service', 'trips'])
    assert.equal(
      before.evidence[name],
      after.evidence[name],
      'Changed ' + name
    );
  return {
    withdrawn: before.changes.filter((x) => !after.changes.includes(x)),
    added: after.changes.filter((x) => !before.changes.includes(x)),
    oldTrip: before.first?.trip ?? null,
    newTrip: after.first?.trip ?? null,
    missesCutoffAfterUpdate: Boolean(
      before.first?.beforeCutoff && !after.first?.beforeCutoff
    ),
  };
}

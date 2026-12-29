// SPDX-License-Identifier: Apache-2.0
// A fixed UTC stop with a repeating service and two explicit-date services.
import assert from 'node:assert/strict';
const day = 86400;
function seconds(clock) {
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(clock);
  if (!match) throw new Error('Invalid stop time');
  return +match[1] * 3600 + +match[2] * 60 + +match[3];
}
const trips = [
  ['NIGHT', 'N8', '24:08:00'],
  ['EARLY', 'E8', '00:08:00'],
  ['NIGHT', 'N0', '00:00:00'],
  ['EARLY', 'E15', '00:15:00'],
  ['FAIR', 'F5', '48:05:00'],
  ['NIGHT', 'N58', '23:58:00'],
];
const exceptions = new Map([
  ['NIGHT/2027-01-02', 2],
  ['EARLY/2027-01-02', 1],
  ['FAIR/2026-12-31', 1],
]);
function active(id, date) {
  const weekly = id === 'NIGHT' && date >= '2026-12-01' && date <= '2027-01-31';
  const override = exceptions.get(id + '/' + date);
  return override === undefined ? weekly : override === 1;
}
function board(start, end) {
  const lookback = Math.floor(
    Math.max(...trips.map((t) => seconds(t[2]))) / day
  );
  const rows = [];
  for (
    let origin = Math.floor(start / day) * day - lookback * day;
    origin < end;
    origin += day
  ) {
    const date = new Date(origin * 1000).toISOString().slice(0, 10);
    for (const [service, trip, time] of trips) {
      if (!active(service, date)) continue;
      const at = origin + seconds(time);
      if (at >= start && at < end) rows.push({ at, trip, date });
    }
  }
  return rows.sort((a, b) => a.at - b.at || a.trip.localeCompare(b.trip));
}
export function audit() {
  const start = Date.parse('2027-01-02T00:00:00Z') / 1000;
  const end = start + 900;
  const rows = board(start, end);
  assert.deepEqual(rows, [
    { at: start + 300, trip: 'F5', date: '2026-12-31' },
    { at: start + 480, trip: 'E8', date: '2027-01-02' },
    { at: start + 480, trip: 'N8', date: '2027-01-01' },
  ]);
  assert.equal(board(end, end + 1)[0].trip, 'E15');
  assert.throws(() => seconds('24:61:00'), /Invalid/);
  for (let cut = start; cut <= end; cut++) {
    assert.deepEqual([...board(start, cut), ...board(cut, end)], rows);
  }
  return rows;
}

import assert from 'node:assert/strict';

const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  timeZoneName: 'shortOffset',
});
function local(instant) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(instant))
    .filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return [`${parts.year}-${parts.month}-${parts.day}`,
    `${parts.hour}:${parts.minute}`, parts.timeZoneName];
}
assert.deepEqual(local('2026-03-08T06:59:00Z'), ['2026-03-08', '01:59', 'GMT-5']);
assert.deepEqual(local('2026-03-08T07:00:00Z'), ['2026-03-08', '03:00', 'GMT-4']);
assert.deepEqual(local('2026-11-01T05:30:00Z'), ['2026-11-01', '01:30', 'GMT-4']);
assert.deepEqual(local('2026-11-01T06:30:00Z'), ['2026-11-01', '01:30', 'GMT-5']);
console.log('Four New York time-zone boundary checks passed.');

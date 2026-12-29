// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assess, drills, sample } from './elapsed.mjs';

const run = (wall, ticks, fields = {}) =>
  assess({ ...sample({ wall, ticks }), ...fields });

test('the same two wall stamps admit three different latency decisions', () => {
  const inputs = drills.slice(0, 3).map(sample);
  assert.equal(new Set(inputs.map((x) => x.start.wallMs)).size, 1);
  assert.equal(new Set(inputs.map((x) => x.end.wallMs)).size, 1);
  assert.deepEqual(
    inputs.map((x) => assess(x).slow),
    [false, true, null]
  );
});

for (const d of drills) {
  test('drill: ' + d.label, () => {
    const result = assess(sample(d));
    assert.equal(result.rule, d.rule);
    assert.equal(result.wallDeltaMs, d.wall);
    assert.equal(result.elapsedNs, d.slow === null ? null : d.ticks);
    assert.equal(result.slow, d.slow);
  });
}

test('derive the wall window by sampling independently floored endpoints', () => {
  // Exhaust all 1,000 microsecond start phases, independent of floorMs.
  for (const us of [0, 1, 500, 999, 1000, 1001, 12750, 999999]) {
    const allowed = new Set();
    for (let phase = 0; phase < 1000; phase++) {
      allowed.add(Math.floor((phase + us) / 1000) - Math.floor(phase / 1000));
    }
    const lo = Math.min(...allowed);
    const hi = Math.max(...allowed);
    const ticks = BigInt(us) * 1000n;
    assert.deepEqual(run(lo, ticks).compatibleWallMs, [String(lo), String(hi)]);
    assert.equal(run(hi, ticks).rule, 'compatible');
    assert.equal(run(lo - 1, ticks).rule, 'behind');
    assert.equal(run(hi + 1, ticks).rule, 'ahead');
  }
});

test('slack is a bound on duration error and can make the lower endpoint negative', () => {
  assert.deepEqual(run(0, 0, { slackNs: '1' }).compatibleWallMs, ['-1', '1']);
  assert.deepEqual(run(0, 0).compatibleWallMs, ['0', '0']);
  assert.deepEqual(run(9, 10000000, { slackNs: '1000000' }).compatibleWallMs, [
    '9',
    '11',
  ]);
});

test('threshold equality and a single nanosecond matter above the safe integer limit', () => {
  assert.equal(run(1000, '999999999').slow, false);
  assert.equal(run(1000, '1000000000').slow, true);
  assert.equal(run(1000, '1000000001').slow, true);
  assert.equal(run(13, '12750000', { budgetNs: '13000000' }).slow, false);
  assert.equal(run(12, '12750000', { budgetNs: '12750000' }).slow, true);
});

test('a positive-to-negative signed wrap can still be a short interval', () => {
  const x = sample(drills[0]);
  x.start.tickNs = '9223372036854775806';
  x.end.tickNs = '-9223372036854775807';
  x.end.wallMs = x.start.wallMs;
  const report = assess(x);
  assert.equal(report.elapsedNs, '3');
  assert.equal(report.rule, 'compatible');
  assert.equal(report.slow, false);
});

test('unknown evidence never becomes zero latency, even with a plausible wall delta', () => {
  for (const change of [
    { tickNs: null },
    { domain: '' },
    { domain: 'demo-b' },
  ]) {
    const x = sample(drills[1]);
    Object.assign(x.end, change);
    const got = assess(x);
    assert.equal(got.rule, 'unpaired');
    assert.equal(got.slow, null);
    assert.equal(got.elapsedNs, null);
    assert.equal(got.compatibleWallMs, null);
  }
  assert.equal(run(0, -1).reason, 'outside-bound');
  assert.equal(run(0, '60000000001').reason, 'outside-bound');
  assert.equal(run(60000, '60000000000').slow, true);
});

test('reject lossy numeric input and invalid bounds', () => {
  for (const value of [
    1,
    ' 2',
    '01',
    '1.4',
    '1e6',
    '9223372036854775808',
    '-9223372036854775809',
  ]) {
    const x = sample(drills[0]);
    x.start.tickNs = value;
    assert.throws(() => assess(x), /signed|int64/);
  }
  for (const bad of [
    { slackNs: '-1' },
    { maxSpanNs: '0' },
    { budgetNs: '0' },
  ]) {
    assert.throws(() => run(0, 0, bad), RangeError);
  }
});

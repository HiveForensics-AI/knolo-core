import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
import { compareHar, notes } from './waterfall.mjs';

test('overlap hides the later finish and TLS is counted just once', () => {
  const r = compareHar(...sample);
  assert.deepEqual(r.before, {
    elapsed: 360000,
    busy: 340000,
    gaps: 20000,
    sum: 700000,
    excess: 360000,
  });
  assert.deepEqual(r.after, {
    elapsed: 500000,
    busy: 420000,
    gaps: 80000,
    sum: 610000,
    excess: 190000,
  });
  assert.equal(r.after.sum - r.before.sum, -90000);
  const { before, after } = r.pairs[2];
  assert.equal(after.start - before.start, 60000);
  assert.equal(after.wait - before.wait, 80000);
  assert.equal(after.end - before.end, 140000);
});

test('join on origin and path, ignoring entry order, query and fragment', () => {
  const [a, b] = structuredClone(sample);
  b.log.pages[0].id = a.log.pages[0].id;
  for (const row of b.log.entries.reverse()) {
    row.pageref = a.log.pages[0].id;
    row.request.url += '?private=1#fragment';
  }
  assert.deepEqual(compareHar(a, b), compareHar(...sample));
});

test('only timing numbers and local ordinals reach the notes', () => {
  const inputs = structuredClone(sample);
  for (const { log } of inputs) {
    const e = log.entries[2];
    e.request.url = 'https://private.example/private-path?private#private';
    e.request.headers = [{ name: 'Authorization', value: 'private' }];
    e.request.cookies = [{ name: 'id', value: 'private' }];
    e.response = { content: { text: 'private' } };
    log.pages[0].title = 'private';
  }
  const r = compareHar(...inputs);
  assert.deepEqual(r, compareHar(...sample));
  assert.doesNotMatch(JSON.stringify(notes(r)), /private|https|example/);
});

test('a query-only distinction is ambiguous and a missing route is not zero', () => {
  const [a, b] = structuredClone(sample);
  const second = b.log.entries[1].request;
  second.url = b.log.entries[2].request.url + '?v=2';
  assert.throws(() => compareHar(a, b), /Ambiguous route/);
  second.url = 'https://other.example/theme.css';
  assert.throws(() => compareHar(a, b), /sets differ/);
  b.log.entries.pop();
  assert.throws(() => compareHar(a, b), /sets differ/);
});

test('reject unusable times and unpaired captures', () => {
  for (const change of [
    (e) => (e.time = NaN),
    (e) => (e.timings.wait = -1),
    (e) => (e.timings.wait = 81),
    (e) => (e.startedDateTime = '2026-01-01T00:00:00'),
    (e) => (e.startedDateTime = '2026-02-30T00:00:00Z'),
    (e) => (e.startedDateTime = '2025-12-31T23:59:59.999Z'),
    (e) => (e.pageref = 'other'),
    (e) => (e.request.method = 'POST'),
    (e) => (e.request.url = 'file:///private'),
  ]) {
    const [a, b] = structuredClone(sample);
    change(a.log.entries[0]);
    assert.throws(() => compareHar(a, b));
  }
  const [a, b] = structuredClone(sample);
  a.log.pages.push(b.log.pages[0]);
  assert.throws(() => compareHar(a, b), /one HAR/);
});

test('preserve fractional milliseconds and ties at the last finish', () => {
  const [a, b] = structuredClone(sample);
  for (const { log } of [a, b]) {
    const [first, second] = log.entries;
    first.time = 100.125;
    second.time = 0.125;
    second.timings.wait = 0;
    log.entries.length = 2;
  }
  const r = compareHar(a, b);
  assert.equal(r.before.busy, 100125);
  assert.equal(r.before.excess, 125);
  assert.match(notes(r)['elapsed-window'][1], /R1, R2 before and R2 after/);
});

test('check the interval sweep against counting occupied milliseconds', () => {
  const [a] = structuredClone(sample);
  let seed = 7;
  const draw = () => (seed = (seed * 16807) % 2147483647) % 30;
  for (let i = 0; i < 100; i++) {
    const occupied = new Set();
    for (const entry of a.log.entries) {
      const start = draw();
      entry.startedDateTime = new Date(
        Date.UTC(2026, 0, 1, 0, 0, 0, start)
      ).toISOString();
      entry.time = draw();
      entry.timings.wait = 0;
      for (let t = start; t < start + entry.time; t++) occupied.add(t);
    }
    const { before } = compareHar(a, a);
    assert.equal(before.busy, occupied.size * 1000);
    assert.equal(before.gaps + before.busy, before.elapsed);
  }
});

test('the chart in the README matches the fixture', () => {
  const program = fileURLToPath(new URL('./chart.mjs', import.meta.url));
  const svg = execFileSync(process.execPath, [program], { encoding: 'utf8' });
  assert.equal(
    svg,
    readFileSync(new URL('./waterfall.svg', import.meta.url), 'utf8')
  );
  assert.match(svg, />[+]140 ms</);
  assert.doesNotMatch(svg, /shop[.]example/);
});

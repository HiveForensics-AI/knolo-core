import assert from 'node:assert/strict';
import test from 'node:test';
import { capture } from './capture.mjs';

// Independent oracle: visit each clock tick sampled in the finite record.
// No phase arcs, gcd, predecessor arithmetic or periodic shortcuts.
function walk(s, p, w, phase, n) {
  const ids = new Set();
  let runs = 0;
  let high = false;
  for (let tick = phase; tick < n * p; tick += s) {
    const index = Math.floor(tick / p);
    const now = tick < index * p + w;
    if (now) ids.add(index);
    if (now && !high) runs++;
    high = now;
  }
  return { seen: ids.size, runs };
}

test('finite trains agree with direct sampling at every offset', () => {
  for (let s = 1; s <= 13; s++) {
    for (let p = 2; p <= 15; p++) {
      let cycle = 1;
      while ((cycle * p) % s) cycle++;
      for (let w = 1; w < p; w++) {
        for (let n = 1; n <= 2 * s + 1; n++) {
          const results = Array.from({ length: s }, (_, phase) =>
            walk(s, p, w, phase, n)
          );
          const counts = results.map((x) => x.seen);
          const first = counts.indexOf(0);
          for (const [phase, { seen, runs }] of results.entries()) {
            const args = [s, p, w, phase, n];
            assert.deepEqual(
              capture(...args),
              {
                seen,
                missed: n - seen,
                runs,
                cycle,
                minSeen: Math.min(...counts),
                maxSeen: Math.max(...counts),
                blindOffsets: counts.filter((x) => !x).length,
                firstBlind: first < 0 ? null : first,
              },
              'S P W phase N = ' + args.join(' ')
            );
          }
        }
      }
    }
  }
});

test('rising edges count, falling edges and the record end do not', () => {
  assert.equal(capture(10, 40, 4, 0, 1).seen, 1);
  assert.equal(capture(10, 40, 4, 4, 1).seen, 0);
  assert.equal(capture(10, 5, 3, 5, 1).seen, 0);
  assert.equal(capture(10, 5, 3, 5, 2).seen, 1);
});

test('a faster clock can miss more and a long high can hide every gap', () => {
  assert.equal(capture(11, 40, 4, 7, 1000).seen, 363);
  assert.equal(capture(10, 40, 4, 7, 1000).seen, 0);
  const wide = capture(10, 40, 35, 2, 1000);
  assert.equal(wide.minSeen, 1000);
  assert.equal(wide.runs, 1);
  assert.equal(capture(10, 40, 35, 7, 1000).runs, 1000);
});

test('large counts need at most one cycle', () => {
  assert.deepEqual(capture(1_000_000, 999_999, 1, 3, 1_000_000_000), {
    seen: 1000,
    missed: 999_999_000,
    runs: 1000,
    cycle: 1_000_000,
    minSeen: 1000,
    maxSeen: 1000,
    blindOffsets: 0,
    firstBlind: null,
  });
  assert.equal(
    capture(1, 1_000_000, 999_999, 0, 1_000_000_000).runs,
    1_000_000_000
  );
});

test('reject invalid clocks, duty cycles, phases and lengths', () => {
  for (const args of [
    [0, 40, 4, 0, 1],
    [10, 1, 1, 0, 1],
    [10, 40, 40, 0, 1],
    [10, 40, 0, 0, 1],
    [10, 40, 4, -1, 1],
    [10, 40, 4, 10, 1],
    [10, 40, 4, 3.5, 1],
    [10, 40, 4, 0, 0],
    [10, 40, 4, 0, NaN],
    [10, 40, 4, 0, 1e9 + 1],
    [1e6 + 1, 40, 4, 0, 1],
    [10, 1e6 + 1, 4, 0, 1],
    ['10', 40, 4, 0, 1],
  ])
    assert.throws(() => capture(...args), RangeError);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { repatch } from './patch.mjs';

const modes = { pin: 1, pair: 2, strip: 4 };
const check = (rows, mode = 'pair') =>
  repatch({ modes, fixtures: rows, change: ['A', mode] });

test('ending exactly on 512 stays put, overflow shifts left without wrapping', () => {
  const result = check([['A', 1, 509, 'strip']], 'strip');
  assert.deepEqual(result.suggested, { start: 509, end: 512 });
  const last = check([
    ['A', 1, 512, 'pin'],
    ['B', 2, 511, 'pair'],
  ]);
  assert.equal(last.overflow, 1);
  assert.deepEqual(last.suggested, { start: 511, end: 512 });
});

test('a tie chooses the lower start and ignores other universes', () => {
  const result = check(
    [
      ['A', 1, 100, 'pin'],
      ['B', 1, 101, 'pair'],
      ['C', 2, 97, 'strip'],
    ],
    'strip'
  );
  assert.deepEqual(result.suggested, { start: 97, end: 100 });
});

test('a valid old patch can leave no space for a wider mode', () => {
  const result = repatch({
    modes: { pin: 1, wall: 511, pair: 2 },
    fixtures: [
      ['A', 1, 1, 'pin'],
      ['B', 1, 2, 'wall'],
    ],
    change: ['A', 'pair'],
  });
  assert.equal(result.suggested, null);
  assert.deepEqual(result.conflicts, [{ fixture: 'B', start: 2, end: 2 }]);
});

test('rejects ambiguous inputs before suggesting a move', () => {
  const a = ['A', 1, 2, 'pair'];
  assert.throws(() => check([a, a]), /repeated/);
  assert.throws(() => check([a, ['B', 1, 3, 'pair']]), /overlaps/);
  assert.throws(() => check([['A', 1, 512, 'pair']]), /range/);
  assert.throws(() => check([['A', 1, 1.5, 'pair']]), /range/);
  assert.throws(() => check([a], 'toString'), /mode/);
  assert.throws(() => check([]), /target/);
});

test('compare the nearest gap with a direct search of every legal start', () => {
  // The last 502 channels are fixed. Enumerate all gaps over the first ten.
  for (let mask = 0; mask < 1024; mask++) {
    if (mask & 16) continue; // channel 5 is the fixture being moved
    const rows = [
      ['A', 1, 5, 'pin'],
      ['wall', 1, 11, 'fixed'],
    ];
    for (let i = 0; i < 10; i++)
      if (mask & (1 << i)) rows.push(['pin' + i, 1, i + 1, 'pin']);
    for (let n = 1; n <= 10; n++) {
      const actual = repatch({
        modes: { pin: 1, fixed: 502, newMode: n },
        fixtures: rows,
        change: ['A', 'newMode'],
      });
      const starts = [];
      for (let s = 1; s + n - 1 <= 10; s++) {
        const occupied = ((1 << n) - 1) << (s - 1);
        if (!(mask & occupied)) starts.push(s);
      }
      starts.sort((x, y) => Math.abs(x - 5) - Math.abs(y - 5) || x - y);
      const best = starts[0];
      assert.deepEqual(
        actual.suggested,
        best ? { start: best, end: best + n - 1 } : null
      );
    }
  }
});

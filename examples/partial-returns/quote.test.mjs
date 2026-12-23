import assert from 'node:assert/strict';
import test from 'node:test';
import { amounts } from './quote.mjs';

// Merchants record the net amount of each unit at checkout.
const paid = { A1: 967, A2: 966, B1: 967 };

test('the same two torn labels can justify two different amounts', () => {
  assert.deepEqual(amounts(paid, ['A?', '?1']), [1933, 1934]);
  assert.deepEqual(amounts(paid, ['?1', 'A?']), [1933, 1934]);
});

test('one clear label can force the other match, even when it arrives last', () => {
  assert.deepEqual(amounts(paid, ['A?', 'A1']), [1933]);
  assert.deepEqual(amounts(paid, ['A1', 'A?']), [1933]);
});

test('ambiguous identity can still yield one quote', () => {
  assert.deepEqual(amounts(paid, ['?1']), [967]);
  assert.deepEqual(amounts(paid, ['??', '??', '??']), [2900]);
});

test('a prior return changes which totals remain possible', () => {
  assert.deepEqual(amounts(paid, ['A?', '?1'], ['A1']), [1933]);
  assert.deepEqual(amounts(paid, ['A?', '?1'], ['A2']), [1934]);
});

test('each unit can be used at most once', () => {
  assert.deepEqual(amounts(paid, ['A1', 'A1']), []);
  assert.deepEqual(amounts(paid, ['A2'], ['A2']), []);
  assert.deepEqual(amounts(paid, ['Z9']), []);
});

test('reject malformed requests or sale records before quoting', () => {
  assert.throws(() => amounts(paid, []));
  assert.throws(() => amounts(paid, ['A*']));
  assert.throws(() => amounts(paid, ['A1'], ['Z9']));
  assert.throws(() => amounts(paid, ['A1'], ['A2', 'A2']));
  assert.throws(() => amounts({ A1: 1.5 }, ['A1']));
  assert.throws(() => amounts({ A1: -1 }, ['A1']));
  assert.throws(() => amounts({ A1: Number.MAX_SAFE_INTEGER, B1: 1 }, ['A1']));
});

test('bound the search and validate the two-character label format', () => {
  const seven = Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => ['A' + i, 1])
  );
  assert.throws(() => amounts(seven, ['A1']));
  assert.throws(() => amounts({ X: 967 }, ['??']));
  assert.throws(() => amounts(paid, 'A1'));
  assert.deepEqual(amounts({ A1: 0 }, ['??']), [0]);
});

test('every pair of scans agrees with a forward model of torn labels', () => {
  // Start with the actual two items, then hide characters on their tickets.
  const masks = (id) => [id, id[0] + '?', '?' + id[1], '??'];
  const codes = Object.keys(paid);
  const scans = new Set(codes.flatMap(masks));
  for (let bits = 0; bits < 8; bits++) {
    const prior = codes.filter((_, i) => bits & (1 << i));
    const left = codes.filter((id) => !prior.includes(id));
    const possible = new Map();
    for (const a of left)
      for (const b of left) {
        if (a === b) continue;
        for (const x of masks(a))
          for (const y of masks(b)) {
            const key = x + y;
            if (!possible.has(key)) possible.set(key, new Set());
            possible.get(key).add(paid[a] + paid[b]);
          }
      }
    for (const x of scans)
      for (const y of scans) {
        const expected = [...(possible.get(x + y) ?? [])].sort((a, b) => a - b);
        assert.deepEqual(
          amounts(paid, [x, y], prior),
          expected,
          [x, y, ...prior].join(' ')
        );
      }
  }
});

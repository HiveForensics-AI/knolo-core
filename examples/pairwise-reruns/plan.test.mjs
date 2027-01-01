import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plan } from './plan.mjs';

const matrix = JSON.parse(
  readFileSync(new URL('./matrix.json', import.meta.url))
);
const change = (update) => plan({ ...matrix, ...update });

test('all values occur, six pairs are missing, and job count misprices the rerun', () => {
  for (let i = 1; i <= 4; i++) {
    const values = matrix.rows
      .filter((r) => matrix.passed.includes(r[0]))
      .map((r) => r[i]);
    assert.equal(new Set(values).size, 2);
  }
  const result = plan(matrix);
  assert.equal(result.status, 'plan');
  assert.deepEqual([result.covered, result.required], [17, 23]);
  assert.deepEqual(result.cheapest, { ids: ['B', 'D', 'G'], minutes: 9 });
  assert.deepEqual(result.fewest, { ids: ['H', 'J'], minutes: 11 });
  assert.deepEqual(change({ rows: matrix.rows.slice().reverse() }), result);
  assert.equal(change({ minutes: 8 }).status, 'over budget');
  assert.equal(change({ minutes: 8 }).shortfall, 1);
});

test('pair coverage leaves a three-way interaction untested', () => {
  const passed = [...matrix.passed, ...plan(matrix).cheapest.ids];
  const report = change({ passed });
  assert.equal(report.status, 'covered');
  assert.deepEqual(report.cheapest, { ids: [], minutes: 0 });
  const interaction = matrix.rows.filter(
    (r) => r[1] === 'windows' && r[2] === '22' && r[3] === 'plain'
  );
  assert.deepEqual(
    interaction.map((r) => r[0]),
    ['I', 'J']
  );
  assert.ok(interaction.every((r) => !passed.includes(r[0])));
});

test('losing both Windows 20 runners blocks exactly one pair', () => {
  const rows = structuredClone(matrix.rows);
  for (const r of rows) if (['G', 'H'].includes(r[0])) r[5] = null;
  const r = change({ rows });
  assert.equal(r.status, 'blocked');
  assert.equal(r.required, 23);
  assert.deepEqual(r.blocked, ['os=windows & node=20']);
  assert.equal(r.cheapest, null);
  assert.equal(r.fewest, null);
  assert.equal(r.shortfall, null);
});

test('bad records fail before planning', () => {
  const [a, ...rest] = matrix.rows;
  for (const update of [
    { passed: ['x'] },
    { passed: ['A', 'A'] },
    { axes: ['os', 'os', 'path', 'package'] },
    { rows: [a, ...rest, a] },
    { rows: [a.slice(0, 5)] },
    { rows: [a, ['M', ...a.slice(1)]] },
    { rows: Array(17).fill(a) },
    { minutes: 9.5 },
    { minute: 1 },
    ...[0, -1, '2', 1.5, Infinity, 1000001].map((x) => ({
      rows: [[...a.slice(0, 5), x]],
    })),
  ])
    assert.throws(() => change(update), TypeError);
});

test('a missing runner can leave its pairs available elsewhere', () => {
  const rows = structuredClone(matrix.rows);
  rows[1][5] = null;
  const result = change({ rows });
  assert.deepEqual(result.blocked, []);
  assert.equal(result.status, 'over budget');
  assert.deepEqual(result.cheapest, { ids: ['H', 'J'], minutes: 11 });
});

test('two axes require every admitted pair and accept a zero allowance', () => {
  const input = {
    axes: ['source', 'mode'],
    passed: ['alpha'],
    minutes: 0,
    rows: [
      ['alpha', 'a', 'a', null],
      ['beta', 'a', 'b', 3],
    ],
  };
  assert.equal(plan(input).shortfall, 3);
  assert.deepEqual(plan(input).missing, ['source=a & mode=b']);
});

// Independent oracle for the 12 jobs. Encode each of six column pairs
// as four bits. Enumerate complete matrices, then subtract the passed jobs.
test('both objectives agree with every complete superset for all 4096 pass sets', () => {
  const bits = matrix.rows.map(([, os, node, path, pkg]) => {
    const a = +(os === 'windows'),
      b = +(node === '22'),
      c = +(path === 'space'),
      d = +(pkg === 'bundle');
    return (
      (1 << (2 * a + b)) |
      (1 << (4 + 2 * a + c)) |
      (1 << (8 + 2 * a + d)) |
      (1 << (12 + 2 * b + c)) |
      (1 << (16 + 2 * b + d)) |
      (1 << (20 + 2 * c + d))
    );
  });
  const all = bits.reduce((x, y) => x | y);
  const sets = Array.from({ length: 4096 }, (_, mask) => {
    const ids = [];
    let minutes = 0,
      pairs = 0;
    matrix.rows.forEach((row, i) => {
      if (mask & (1 << i)) {
        ids.push(row[0]);
        minutes += row[5];
        pairs |= bits[i];
      }
    });
    return { mask, ids, minutes, pairs };
  });
  const complete = sets.filter((s) => s.pairs === all);
  for (const done of sets) {
    const answer = change({ passed: done.ids });
    const costs = [],
      sizes = [];
    for (const s of complete) {
      if ((done.mask & s.mask) !== done.mask) continue;
      const extra = sets[s.mask ^ done.mask];
      const cost = String(extra.minutes).padStart(3, '0'),
        size = String(extra.ids.length).padStart(2, '0');
      costs.push(cost + size + extra.ids.join(''));
      sizes.push(size + cost + extra.ids.join(''));
    }
    assert.equal(answer.cheapest.ids.join(''), costs.sort()[0].slice(5));
    assert.equal(answer.fewest.ids.join(''), sizes.sort()[0].slice(5));
    assert.equal(answer.cheapest.minutes, Number(costs[0].slice(0, 3)));
    assert.equal(answer.fewest.minutes, Number(sizes[0].slice(2, 5)));
    assert.equal(
      answer.covered,
      done.pairs.toString(2).replaceAll('0', '').length
    );
    assert.equal(answer.required, 23);
  }
});

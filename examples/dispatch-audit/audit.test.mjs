// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { audit, inspectPlan, minimumCost, readDispatch } from './audit.mjs';

const sample = (name) => readFileSync(new URL('./proof/' + name, import.meta.url));
const image = sample('files.v5');
const receipt = JSON.parse(sample('seabird.receipt.json'));
const survey = JSON.parse(sample('survey.receipt.json'));
const { sheet } = readDispatch(image, receipt);
const release = [[1, 5], [4, 2, 7], [3, 6]];
const estimate = [[1, 5], [2, 4, 6], [3, 7]];

test('the cited bytes give a feasible 51-unit plan with both depot legs', () => {
  const report = audit(image, receipt, release);
  assert.equal(report.verdict, 'optimal');
  assert.equal(report.cost, 51);
  assert.deepEqual(report.loads, [7, 8, 8]);
  assert.deepEqual(report.legs, [[6, 2, 8], [7, 2, 4, 3], [4, 9, 6]]);
  assert.equal(report.evidence.receiptId, receipt.receipt.receiptId);
  assert.equal(report.evidence.objectId, receipt.receipt.returned[0].objectId);
});

test('a valid receipt for a different question fails the release check', () => {
  assert.equal(verifyKnoloReceiptBundleV1(survey, image).decision, 'allow');
  assert.throws(() => audit(image, survey, release), /expected the dispatch query/);
});

test('a changed image or an incomplete citation never produces a dispatch', () => {
  const copy = Buffer.from(image);
  copy[copy.length - 1] ^= 1;
  assert.throws(() => audit(copy, receipt, release));
  const truncated = structuredClone(receipt);
  truncated.receipt.returned[0].end -= 1;
  assert.throws(() => audit(image, truncated, release));
});

test('rounding just once reverses the winning plan', () => {
  function surveyCost(plan) {
    let total = 0;
    for (const route of plan) {
      let [x, y] = sheet.depot;
      for (const id of [...route, 0]) {
        const [u, v] = id ? sheet.stops[id - 1] : sheet.depot;
        total += Math.hypot(x - u, y - v);
        [x, y] = [u, v];
      }
    }
    return Math.round(total);
  }
  assert.deepEqual([surveyCost(release), surveyCost(estimate)], [53, 52]);
  const other = audit(image, receipt, estimate);
  assert.equal(other.verdict, 'longer');
  assert.equal(other.cost, 52);
  assert.equal(other.gap, 1);
});

test('44 is a distance, but ten crates do not fit in the first van', () => {
  const report = audit(image, receipt, [[1, 5, 6], [2, 4], [3, 7]]);
  assert.equal(report.cost, 44);
  assert.equal(report.verdict, 'overload');
  assert.equal(report.overloadedVan, 1);
  assert.equal(report.loads[0], 10);
  assert.equal(report.capacity, 9);
  assert.ok(!('gap' in report));
});

test('catch duplicate, missing, invalid and empty stops and extra vans', () => {
  for (const [routes, reason] of [
    [[[1, 5], [4, 2, 7], [3, 5]], /duplicate/],
    [[[1, 5], [4, 2, 7], [3]], /missing/],
    [[[1, 5], [4, 2, 7], [3, 0]], /invalid/],
    [[[1, 5], [4, 2, 7], [3, '6']], /invalid/],
    [[[], [1, 2, 3], [4, 5, 6, 7]], /empty/],
    [[[1], [5], [4, 2, 7], [3, 6]], /fleet/],
  ]) assert.throws(() => inspectPlan(sheet, routes), reason);
});

test('a van can stay home, and an impossible load has no finite optimum', () => {
  const tiny = { ...sheet, depot: [0, 0], stops: [[3, 4, 1], [6, 8, 1]] };
  assert.equal(minimumCost(tiny), 20);
  assert.equal(minimumCost({ ...tiny, capacity: 1 }), 30);
  assert.equal(minimumCost({ ...tiny, capacity: 1, vehicles: 1 }), Infinity);
});

// Independent oracle. With 23 crates we need exactly three vans. Enumerate
// permutations with two cuts, ignoring direction and the order of the vans.
test('all 171 distinct feasible schedules agree with the subset solver', () => {
  const points = [sheet.depot, ...sheet.stops];
  let count = 0;
  let best = Infinity;
  function enumerate(prefix, left) {
    if (left.length) {
      for (const x of left) enumerate([...prefix, x], left.filter((v) => v !== x));
      return;
    }
    for (let i = 1; i < prefix.length - 1; i++) {
      for (let j = i + 1; j < prefix.length; j++) {
        const vans = [prefix.slice(0, i), prefix.slice(i, j), prefix.slice(j)];
        if (vans.some((r) => r[0] > r.at(-1))) continue;
        const [a, b, c] = vans.map((r) => Math.min(...r));
        if (!(a < b && b < c)) continue;
        if (vans.some((r) => r.reduce((s, k) => s + points[k][2], 0) > 9)) continue;
        count++;
        let total = 0;
        for (const route of vans) {
          let last = 0;
          for (const k of [...route, 0]) {
            const dx = points[k][0] - points[last][0];
            const dy = points[k][1] - points[last][1];
            total += Math.floor(Math.sqrt(dx * dx + dy * dy) + 0.5);
            last = k;
          }
        }
        best = Math.min(total, best);
      }
    }
  }
  enumerate([], [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(count, 171);
  assert.equal(best, 51);
  assert.equal(minimumCost(sheet), best);
});

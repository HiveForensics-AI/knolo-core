import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { review } from './review.mjs';

const card = (mode) => readFileSync(new URL(`skills/${mode}/SKILL.md`, import.meta.url), 'utf8');
const flush = card('flush');
const inventory = card('return');
const order = JSON.parse(readFileSync(new URL('ticket.json', import.meta.url), 'utf8'));

test('one ticket changes outcome when the tail is a separate piece', () => {
  assert.deepEqual(review({ ...order, mode: 'flush' }, flush), {
    status: 'exact',
    separations: 3,
    balanceMm: '0.0',
    shortfallMm: '0.0',
  });
  assert.deepEqual(review({ ...order, mode: 'return' }, inventory), {
    status: 'short',
    separations: 4,
    balanceMm: '-3.2',
    shortfallMm: '103.2',
  });
});

test('four lengths alone fit but three intervening kerfs do not', () => {
  const partsMm = ['600', '600', '600', '590'];
  assert.equal(review({ ...order, mode: 'flush', partsMm }, flush).balanceMm, '-9.6');
});

test('the rule card supplies the inclusive inventory threshold', () => {
  const job = { ...order, mode: 'return', partsMm: ['2286.8'] };
  assert.deepEqual(review(job, inventory), {
    status: 'returnable',
    separations: 1,
    balanceMm: '100.0',
    shortfallMm: '0.0',
  });
  const shorter = { ...job, partsMm: ['2286.9'] };
  assert.equal(review(shorter, inventory).status, 'scrap');
  // Substitute a different shop rule in memory, without touching the pinned pack.
  const higher = inventory.replace('"100.0"', '"120.0"');
  assert.equal(review(job, higher).status, 'scrap');
});

test('one flush part needs no separation and excess is not an exact fit', () => {
  const job = { ...order, mode: 'flush', partsMm: ['2390'] };
  assert.deepEqual(review(job, flush), {
    status: 'exact',
    separations: 0,
    balanceMm: '0.0',
    shortfallMm: '0.0',
  });
  assert.equal(review({ ...job, partsMm: ['2389.9'] }, flush).status, 'surplus');
});

test('ask about a missing end condition or a mismatched search result', () => {
  assert.throws(() => review(order, flush), /mode/);
  assert.throws(() => review({ ...order, mode: 'flush' }, inventory), /mode/);
  assert.throws(() => review({ ...order, mode: 'return' }, ''), /one rule/);
  assert.throws(() => review({ ...order, mode: 'return' }, inventory + inventory), /one rule/);
});

test('do not round extra digits or assume an omitted field is zero', () => {
  for (const changes of [
    { kerfMm: '3.25' },
    { kerfMm: '0' },
    { kerfMm: undefined },
    { trimMm: ['5'] },
    { trimMm: [null, '5'] },
    { partsMm: [] },
    { partsMm: ['0'] },
    { stockMm: -2 },
    { stockMm: '2.4m' },
  ]) {
    assert.throws(() => review({ ...order, mode: 'flush', ...changes }, flush));
  }
});

test('a separate tail needs one kerf plus the inventory minimum', () => {
  const job = { ...order, mode: 'return' };
  const exact = review({ ...job, stockMm: '2503.2' }, inventory);
  assert.deepEqual(exact, {
    status: 'returnable',
    separations: 4,
    balanceMm: '100.0',
    shortfallMm: '0.0',
  });
  const below = review({ ...job, stockMm: '2503.1' }, inventory);
  assert.deepEqual(below, {
    status: 'scrap',
    separations: 4,
    balanceMm: '99.9',
    shortfallMm: '0.1',
  });
});

test('zero trim is explicit and a contradictory end rule requires review', () => {
  const job = { ...order, mode: 'flush', trimMm: ['0', '0'], stockMm: '2390' };
  assert.equal(review(job, flush).status, 'exact');
  const inconsistent = flush.replace('"cutsAfterLast":0', '"cutsAfterLast":1');
  assert.throws(() => review(job, inconsistent), /Inconsistent/);
});

test('a nonnegative balance can still leave a purchasing shortfall', () => {
  const parts = { ...order, mode: 'return', stockMm: '2453.2' };
  const quote = review(parts, inventory);
  assert.equal(quote.balanceMm, '50.0');
  assert.equal(quote.shortfallMm, '50.0');
  assert.equal(review(parts, inventory.replace('"100.0"', '"120.0"')).shortfallMm, '70.0');
  assert.equal(review({ ...parts, stockMm: '2600' }, inventory).shortfallMm, '0.0');
  assert.equal(review({ ...order, mode: 'flush', stockMm: '2399.9' }, flush).shortfallMm, '0.1');
});

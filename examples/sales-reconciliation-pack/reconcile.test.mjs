import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcile } from './reconcile.mjs';

const row = (line_id, date, product, net_sales) => ({ line_id, date, product, net_sales });
test('reconciles totals and preserves source rows', () => {
  const rows = [row('1', '2026-01-01', 'A', '0.10'),
    row('2', '2026-02-01', 'A', '0.20'), row('3', '2026-02-02', 'B', '1.00')];
  const original = structuredClone(rows);
  const result = reconcile(rows, { currency: 'INR' });
  assert.equal(result.totalMinor, '130');
  assert.deepEqual(result.monthlyMinor, { '2026-01': '10', '2026-02': '120' });
  assert.deepEqual(result.productMinor, { A: '30', B: '100' });
  assert.equal(result.included + result.excluded.length, rows.length);
  assert.deepEqual(rows, original);
});
test('excludes all duplicate IDs and invalid data', () => {
  const rows = [row('x', '2026-01-01', 'A', '9'), row('x', '2026-01-02', 'A', '8'),
    row('y', '2026-02-30', 'B', '2'), row('z', '2026-01-01', 'B', '1.234')];
  const result = reconcile(rows, { currency: 'INR' });
  assert.equal(result.totalMinor, '0');
  assert.deepEqual(result.excluded.map(x => x.reason),
    ['duplicate ID', 'duplicate ID', 'invalid date', 'invalid amount']);
});
test('refunds require an explicit policy', () => {
  const rows = [row('1', '2026-01-01', 'A', '-2.50')];
  assert.equal(reconcile(rows, { currency: 'INR' }).excluded.length, 1);
  assert.equal(reconcile(rows, { currency: 'INR', allowRefunds: true }).totalMinor, '-250');
});
test('requires a currency', () => {
  assert.throws(() => reconcile([]), TypeError);
  assert.throws(() => reconcile([], { currency: 'JPY' }), TypeError);
  assert.throws(() => reconcile([], { currency: 'INR', allowRefunds: 'false' }), TypeError);
});

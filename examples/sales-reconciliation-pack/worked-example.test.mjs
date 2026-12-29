import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reconcile } from './reconcile.mjs';

const skill = readFileSync(new URL('./skills/sales-reconciliation/SKILL.md', import.meta.url), 'utf8');
const block = /\x60\x60\x60json\s*([\s\S]*?)\x60\x60\x60/.exec(skill);
assert.ok(block, 'The skill must contain the worked example');
const rows = JSON.parse(block[1]);

test('worked example matches the published totals and exclusions', () => {
  const result = reconcile(rows, { currency: 'INR', allowRefunds: true });
  assert.equal(rows.length, result.included + result.excluded.length);
  assert.equal(result.included, 4);
  assert.deepEqual(result.excluded.map(x => [x.sourceRow, x.reason]), [
    [4, 'duplicate ID'], [5, 'duplicate ID'], [6, 'invalid date'], [7, 'missing product']
  ]);
  assert.equal(result.totalMinor, '17000');
  assert.deepEqual(result.monthlyMinor, { '2026-01': '15000', '2026-02': '2000' });
  assert.deepEqual(result.productMinor, { Tea: '9000', Coffee: '8000' });
  for (const values of [result.monthlyMinor, result.productMinor]) {
    assert.equal(Object.values(values).reduce((sum, x) => sum + BigInt(x), 0n).toString(),
      result.totalMinor);
  }
});

test('unconfirmed refunds remain excluded', () => {
  const result = reconcile(rows, { currency: 'INR' });
  assert.equal(result.totalMinor, '18000');
  assert.equal(result.included, 3);
  assert.ok(result.excluded.some(x => x.sourceRow === 3 && x.reason === 'refund policy required'));
});

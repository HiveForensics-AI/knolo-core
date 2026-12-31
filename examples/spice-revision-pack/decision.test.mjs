// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide } from './decision.mjs';
const { reference } = JSON.parse(
  readFileSync(new URL('./cases.json', import.meta.url), 'utf8')
);
test('a finer grid can still miss reference samples', () => {
  const base = { ...reference, stepNs: 6, stopNs: 600 };
  assert.equal(decide({ ...base, stepNs: 3 }, base), 'match');
  assert.equal(decide({ ...base, stepNs: 4 }, base), 'reject');
  assert.equal(decide({ ...base, stepNs: 0 }, base), 'reject');
  assert.equal(decide({ ...base, stopNs: null }, base), 'hold');
});

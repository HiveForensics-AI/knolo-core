// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide } from './decision.mjs';
const { reference } = JSON.parse(
  readFileSync(new URL('./cases.json', import.meta.url), 'utf8')
);
test('a voltage margin never substitutes for pin mapping', () => {
  assert.equal(decide({ ...reference, ratingV: 16 }, reference), 'match');
  assert.equal(
    decide({ ...reference, ratingV: 16, pad1: 'OUT' }, reference),
    'reject'
  );
  assert.equal(decide({ ...reference, ratingV: 11.99 }, reference), 'reject');
  assert.equal(decide({ ...reference, pad2: null }, reference), 'hold');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('evidence-gate uses setUTCFullYear instead of Date.UTC for calendar validation', () => {
  const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  assert.equal(src.includes('Date.UTC('), false);
  assert.ok(src.includes('calendar.setUTCFullYear(year, month - 1, day)'));
});
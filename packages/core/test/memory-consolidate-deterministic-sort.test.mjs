import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('memory/consolidate.ts uses compareCodeUnits instead of localeCompare in filter normalization', () => {
  const src = readFileSync(
    new URL('../src/memory/consolidate.ts', import.meta.url),
    'utf8',
  );
  assert.equal(
    /\.localeCompare\(/.test(src),
    false,
    'consolidate.ts should not call localeCompare()',
  );
  assert.ok(src.includes('.sort(compareCodeUnits)'));
});

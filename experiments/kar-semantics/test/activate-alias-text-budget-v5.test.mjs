import test from 'node:test';
import assert from 'node:assert/strict';
import { activate } from '../src/activate.mjs';

function simpleTokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));
}

function claim(id, aliases) {
  return { id, subject: 'holder', object: 'license', predicate: 'cancel', aliases, evidenceIds: ['doc-' + id] };
}


test('v5: huge no-space aliases are charged before includes scan (1,000 claims x 100 aliases)', () => {
  const hugeNoSpace = 'a'.repeat(5_000_000);
  const aliases = new Array(100).fill(hugeNoSpace);
  const claims = Array.from({ length: 1_000 }, (_, i) => claim('c' + i, aliases));
  const started = performance.now();
  assert.throws(() => activate('a a', { claims }, simpleTokenize), RangeError);
  assert.ok(performance.now() - started < 200, 'must fail fast');
});

test('v5: small aliases and normal claim text still activate', () => {
  const claims = [claim('c1', ['alpha']), claim('c2', ['beta gamma'])];
  assert.doesNotThrow(() => activate('alpha beta gamma', { claims }, simpleTokenize));
});

test('v5: huge blank subject repeated across 50,000 claims throws RangeError fast', () => {
  const hugeBlank = ' '.repeat(1_000_000);
  const claims = Array.from({ length: 50_000 }, (_, i) => ({ ...claim('c' + i, []), subject: hugeBlank }));
  const started = performance.now();
  assert.throws(() => activate('holder', { claims }, simpleTokenize), RangeError);
  assert.ok(performance.now() - started < 200, 'must fail fast');
});

test('v5: oversized query throws RangeError', () => {
  assert.throws(() => activate('q'.repeat(2_000_001), { claims: [] }, simpleTokenize), RangeError);
});


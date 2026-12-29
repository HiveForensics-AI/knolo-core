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

test('v4: huge phrase split is charged before allocation (1,000 claims x 100 aliases)', () => {
  const phrase = 'a '.repeat(50_000);
  const aliases = new Array(100).fill(phrase);
  const claims = Array.from({ length: 1_000 }, (_, i) => claim('c' + i, aliases));
  const started = performance.now();
  assert.throws(() => activate('a a', { claims }, simpleTokenize), RangeError);
  assert.ok(performance.now() - started < 200, 'must fail fast');
});

test('v4: dense oversized claims, edges and tokenize output all throw RangeError', () => {
  const denseHuge = new Array(100_001).fill(null);
  assert.throws(() => activate('q', { claims: denseHuge }, simpleTokenize), RangeError);
  assert.throws(() => activate('q', { claims: [], edges: denseHuge }, simpleTokenize), RangeError);
  assert.throws(() => activate('q', { claims: [] }, () => denseHuge), RangeError);
});

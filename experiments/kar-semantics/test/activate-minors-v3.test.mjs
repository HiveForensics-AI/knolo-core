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

test('v3: dense 100,001-element aliases and evidenceIds fail closed with RangeError', () => {
  const big = new Array(100_001).fill('nomatch');
  assert.throws(() => activate('zzz', { claims: [claim('c1', big)] }, simpleTokenize), RangeError);
  const c = claim('c2', ['x']);
  c.evidenceIds = big;
  assert.throws(() => activate('zzz', { claims: [c] }, simpleTokenize), RangeError);
});

test('v3: cumulative MAX_TOTAL_ELEMENTS overflow (3 claims x 70,000 aliases) throws RangeError', () => {
  const claims = [1, 2, 3].map((n) => claim('c' + n, new Array(70_000).fill('nomatch')));
  assert.throws(() => activate('zzz', { claims }, simpleTokenize), RangeError);
});

test('v3: hasPhrase quadratic reproducer fails closed quickly', () => {
  const query = 'a '.repeat(20_000);
  const phrase = 'a '.repeat(10_000) + 'b';
  const claims = Array.from({ length: 100 }, (_, i) => claim('c' + i, [phrase]));
  const started = performance.now();
  assert.throws(() => activate(query, { claims }, simpleTokenize), RangeError);
  assert.ok(performance.now() - started < 500);
});

test('v3: multi-word aliases still seed via indexed phrase search', () => {
  const res = activate('please end contract now', { claims: [claim('c1', ['end contract'])] }, simpleTokenize);
  assert.deepEqual(res.seeds, ['c1']);
});

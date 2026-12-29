import test from 'node:test';
import assert from 'node:assert/strict';
import { activate } from '../src/activate.mjs';

const simpleTokenize = (text) =>
  String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

function claim(id, entityAliases, actionAliases = ['zzz']) {
  return { id, relation: 'supports', evidenceIds: ['doc-' + id], entityAliases, actionAliases };
}


test('v5: huge no-space aliases are charged before includes scan (1,000 claims x 100 aliases)', () => {
  const hugeNoSpace = 'a'.repeat(5_000_000);
  const aliases = new Array(100).fill(hugeNoSpace);
  const claims = Array.from({ length: 1_000 }, (_, i) => claim('c' + i, aliases));
  const started = performance.now();
  assert.throws(() => activate('a a', { claims }, simpleTokenize), RangeError);
  assert.ok(performance.now() - started < 200, 'must fail fast');
});

test('v5: small no-space and phrase aliases still match normally', () => {
  const claims = [claim('c1', ['alpha']), claim('c2', ['beta gamma'])];
  assert.doesNotThrow(() => activate('alpha beta gamma', { claims }, simpleTokenize));
});


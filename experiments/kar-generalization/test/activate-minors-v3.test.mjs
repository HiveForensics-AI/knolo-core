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

test('v3: dense 100,001-element entityAliases fails closed with RangeError', () => {
  const big = new Array(100_001).fill('nomatch');
  assert.throws(() => activate('lantern', { claims: [claim('c1', big)] }, simpleTokenize), RangeError);
});

test('v3: cumulative MAX_TOTAL_ELEMENTS overflow (3 claims x 70,000 aliases) throws RangeError', () => {
  const claims = [1, 2, 3].map((n) => claim('c' + n, new Array(70_000).fill('nomatch')));
  assert.throws(() => activate('lantern', { claims }, simpleTokenize), RangeError);
});

test('v3: hasPhrase quadratic reproducer fails closed quickly', () => {
  const query = 'a '.repeat(20_000);
  const phrase = 'a '.repeat(10_000) + 'b';
  const claims = Array.from({ length: 100 }, (_, i) => claim('c' + i, [phrase]));
  const started = performance.now();
  assert.throws(() => activate(query, { claims }, simpleTokenize), RangeError);
  assert.ok(performance.now() - started < 500);
});

test('v3: tokenize rethrows a non-TypeError RangeError intact', () => {
  const boom = new RangeError('tokenizer boom');
  assert.throws(() => activate('q', { claims: [] }, () => { throw boom; }), (err) => err === boom);
});

test('v3: tokenize returning an oversized array throws RangeError', () => {
  const huge = new Array(100_001).fill({ term: 'a' });
  assert.throws(() => activate('q', { claims: [] }, () => huge), RangeError);
});

test('v3: sparse claims array below MAX_ARRAY_ITEMS throws TypeError', () => {
  assert.throws(() => activate('q', { claims: new Array(10) }, simpleTokenize), TypeError);
});

test('v3: multi-word aliases still match via indexed phrase search', () => {
  const res = activate('please end the lantern contract', { claims: [claim('c1', ['lantern contract'], ['end'])] }, simpleTokenize);
  assert.equal(JSON.stringify(res).includes('doc-c1'), true);
});

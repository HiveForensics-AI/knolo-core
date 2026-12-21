import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import grade, { makeGrader, compareQuote } from './citation.mjs';

const dir = new URL('../windows-node-ci-pack/verification/', import.meta.url);
const raw = readFileSync(new URL('search.receipt.json', dir));
const image = readFileSync(new URL('skills.v5', dir));
const digest = (data) =>
  'sha256-' + createHash('sha256').update(data).digest('hex');
const second = { config: { span: 2 } };
const phrase = { span: 2, start: 146, end: 164, quote: 'core.autocrlf=true' };

test('the same words in another returned span are insufficient', () => {
  const first = { ...phrase, span: 1, start: 167, end: 185 };
  assert.equal(grade(first, { config: { span: 1 } }).pass, true);
  assert.equal(grade(first, second).pass, false);
  assert.equal(grade(JSON.stringify(phrase), second).score, 1);
  assert.equal(grade({ ...first, span: 2 }, second).score, 0);
  assert.equal(
    grade({ ...phrase, quote: 'core.autocrlf=True' }, second).score,
    0
  );
});

test('a replayed partial window retains absolute offsets and excludes adjacent bytes', () => {
  const doc = JSON.parse(raw);
  Object.assign(doc.receipt.returned[1], { start: 146, end: 164 });
  const narrowed = Buffer.from(JSON.stringify(doc));
  const check = makeGrader(narrowed, image, digest(narrowed));
  assert.equal(check(phrase, second).pass, true);
  const next = {
    span: 2,
    start: 166,
    end: 196,
    quote: 'gets CRLF in the working tree.',
  };
  assert.equal(grade(next, second).pass, true);
  assert.equal(check(next, second).pass, false);
  assert.equal(check({ ...phrase, start: 0, end: 18 }, second).pass, false);
});

test('malformed answers fail without echoing their content', () => {
  for (const bad of [
    null,
    'private input',
    [],
    { span: '2' },
    { start: 146.5 },
    { start: -1 },
    { end: 146 },
    { end: 314 },
    { end: 2 ** 54 },
    { quote: '' },
    { quote: 7 },
  ]) {
    const output =
      bad && bad.constructor === Object ? { ...phrase, ...bad } : bad;
    const verdict = grade(output, second);
    assert.deepEqual([verdict.pass, verdict.score], [false, 0]);
    assert.doesNotMatch(verdict.reason, /private input|autocrlf/);
  }
  for (const span of [undefined, 0, 4, '2', 1.5]) {
    assert.throws(() => grade(phrase, { config: { span } }), /config.span/);
  }
});

test('a pin and replay are both required before grading', () => {
  const changed = Buffer.concat([raw, Buffer.from(' ')]);
  assert.throws(() => makeGrader(changed, image, digest(raw)), /digest/);
  const doc = JSON.parse(raw);
  doc.receipt.queryResult.resultRoot = 'sha256-' + '0'.repeat(64);
  const invalid = Buffer.from(JSON.stringify(doc));
  assert.throws(() => makeGrader(invalid, image, digest(invalid)));
  assert.throws(() => makeGrader(raw, image.subarray(10), digest(raw)));
  const original = JSON.parse(raw);
  original.redacted = null;
  const unredacted = Buffer.from(JSON.stringify(original));
  assert.throws(() => makeGrader(unredacted, image, digest(unredacted)));
});

test('a byte range must decode without replacement, stripping or normalization', () => {
  const bytes = Buffer.from('Chuyến xe đêm từ Sài Gòn');
  const offset = bytes.indexOf('ế');
  assert.equal(
    compareQuote(bytes.subarray(offset, offset + 3), 'ế').pass,
    true
  );
  for (const cut of [
    bytes.subarray(offset, offset + 2),
    bytes.subarray(offset + 2, offset + 3),
  ]) {
    assert.match(compareQuote(cut, '\uFFFD').reason, /UTF-8/);
  }
  assert.equal(
    compareQuote(Buffer.from('ế'), 'ế'.normalize('NFD')).pass,
    false
  );
  assert.equal(compareQuote(Buffer.from('\uFEFFbus'), 'bus').pass, false);
});

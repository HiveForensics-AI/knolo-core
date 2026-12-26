import assert from 'node:assert/strict';
import test from 'node:test';
import { citationHeader, sliceText } from '../dist/chunk.js';

test('sliceText rejects non-string text and non-boolean markdown flag', () => {
  assert.throws(() => sliceText(123, false), TypeError);
  assert.throws(() => sliceText(null, true), TypeError);
  assert.throws(() => sliceText('hello', 'true'), TypeError);
  assert.throws(() => sliceText('hello', 1), TypeError);
  assert.deepEqual(sliceText('# Heading\nbody', true), [
    { startLine: 1, endLine: 2, text: '# Heading\nbody' },
  ]);
});

test('citationHeader rejects non-plain objects and inherited or non-string fields', () => {
  assert.throws(() => citationHeader(null), TypeError);
  assert.throws(() => citationHeader([]), TypeError);
  assert.throws(
    () =>
      citationHeader(
        Object.create({ source: 'a.md', locator: 'L1', body: 'hi' })
      ),
    TypeError
  );
  assert.throws(
    () =>
      citationHeader({ source: 'a.md', locator: 'L1', body: 'hi', when: 123 }),
    TypeError
  );
  const hdr = citationHeader({
    source: 'a.md',
    locator: 'L1-L2',
    when: '2026-01-01',
    body: 'text',
  });
  assert.equal(hdr, 'source: a.md\nlocator: L1-L2\nwhen: 2026-01-01\n\ntext');
});

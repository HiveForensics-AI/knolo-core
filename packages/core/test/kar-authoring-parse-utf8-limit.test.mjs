import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/index.js';

test('parseAuthoringDocument enforces maxSourceBytes by UTF-8 byte length and rejects symbol limit keys', () => {
  // 10 CJK characters = 10 UTF-16 code units, but 30 UTF-8 bytes.
  const multibyte = JSON.stringify({ note: '漢'.repeat(10) });
  assert.equal(multibyte.length < 30, true);
  const utf8Bytes = new TextEncoder().encode(multibyte).byteLength;
  assert.equal(utf8Bytes > 30, true);

  const rejected = parseAuthoringDocument(multibyte, { maxSourceBytes: 30 });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

  const exact = parseAuthoringDocument(multibyte, {
    maxSourceBytes: utf8Bytes,
  });
  assert.equal(exact.ok, true);

  const symLimits = { [Symbol('extra')]: 1 };
  const badLimits = parseAuthoringDocument('{}', symLimits);
  assert.equal(badLimits.ok, false);
  assert.equal(badLimits.diagnostics[0].code, 'CEG_LIMIT_INVALID');
});

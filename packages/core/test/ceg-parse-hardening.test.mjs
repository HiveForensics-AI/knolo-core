import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('parseAuthoringDocument and parseCegSource fail closed on non-string text inputs', () => {
  for (const badText of [null, undefined, 42, {}, []]) {
    const doc = parseAuthoringDocument(badText);
    assert.equal(doc.ok, false);
    assert.equal(doc.diagnostics[0].code, 'CEG_PARSE');

    const src = parseCegSource(badText);
    assert.equal(src.ok, false);
    assert.equal(src.diagnostics[0].code, 'CEG_PARSE');
  }
});

test('parseAuthoringDocument preserves default limits on explicit undefined overrides', () => {
  // Previously `{ ...CEG_LIMITS, maxSourceBytes: undefined }` disabled the size limit completely.
  const huge = '{"a":"' + 'x'.repeat(32) + '"}';
  const ok = parseAuthoringDocument(huge, { maxSourceBytes: undefined });
  assert.equal(ok.ok, true);

  // Explicit undefined for maxDepth must not disable depth checking either.
  const deepJson = '['.repeat(40) + ']'.repeat(40);
  const deepResult = parseAuthoringDocument(deepJson, { maxDepth: undefined });
  assert.equal(deepResult.ok, false);
  assert.equal(deepResult.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});

test('parseAuthoringDocument and parseCegSource fail closed on invalid or non-plain limits', () => {
  for (const badLimits of [
    null,
    '100',
    [],
    Object.create({ maxSourceBytes: 100 }),
    { maxSourceBytes: Number.NaN },
    { maxSourceBytes: -1 },
    { maxSourceBytes: Number.POSITIVE_INFINITY },
    { maxSourceBytes: 1.5 },
    { maxDepth: '32' },
  ]) {
    const doc = parseAuthoringDocument('{"a":1}', badLimits);
    assert.equal(doc.ok, false, `expected invalid limits to fail: ${String(badLimits)}`);
    assert.equal(doc.diagnostics[0].code, 'CEG_LIMIT_INVALID');

    const src = parseCegSource('{"a":1}', badLimits);
    assert.equal(src.ok, false, `expected invalid limits to fail in parseCegSource: ${String(badLimits)}`);
    assert.equal(src.diagnostics[0].code, 'CEG_LIMIT_INVALID');
  }
});

test('parseAuthoringDocument enforces maxSourceBytes before trimStart on whitespace-padded payloads', () => {
  // Verify oversized whitespace-padded text returns CEG_LIMIT_EXCEEDED without needing trimStart()
  let trimCalled = false;
  const origTrimStart = String.prototype.trimStart;
  try {
    String.prototype.trimStart = function trackedTrimStart() {
      trimCalled = true;
      return origTrimStart.call(this);
    };
    const res = parseAuthoringDocument(' '.repeat(100) + '{"a":1}', { maxSourceBytes: 16 });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
    assert.equal(trimCalled, false, 'trimStart should not run before maxSourceBytes check');
  } finally {
    String.prototype.trimStart = origTrimStart;
  }
});

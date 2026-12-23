import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CEG_LIMITS,
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('parseAuthoringDocument and parseCegSource reject unknown limit keys and own __proto__ keys', () => {
  const unknownCases = [
    { limits: { maxBytes: 100 }, expectedPath: 'maxBytes' },
    { limits: { maxSourceBytes: 1024, extraLimit: 5 }, expectedPath: 'extraLimit' },
    { limits: JSON.parse('{"__proto__":{"maxSourceBytes":1}}'), expectedPath: '__proto__' },
  ];

  for (const { limits, expectedPath } of unknownCases) {
    const doc = parseAuthoringDocument('{"a":1}', limits);
    assert.equal(doc.ok, false);
    assert.equal(doc.diagnostics[0].code, 'CEG_LIMIT_INVALID');
    assert.equal(doc.diagnostics[0].path, expectedPath);

    const src = parseCegSource('{"format":"ceg-source-1"}', limits);
    assert.equal(src.ok, false);
    assert.equal(src.diagnostics[0].code, 'CEG_LIMIT_INVALID');
    assert.equal(src.diagnostics[0].path, expectedPath);
  }
});

test('parseAuthoringDocument and parseCegSource reject -0 limits while keeping 0 valid and catching throwing getters', () => {
  for (const badLimits of [{ maxSourceBytes: -0 }, { maxDepth: -0 }]) {
    const doc = parseAuthoringDocument('{"a":1}', badLimits);
    assert.equal(doc.ok, false);
    assert.equal(doc.diagnostics[0].code, 'CEG_LIMIT_INVALID');

    const src = parseCegSource('{"format":"ceg-source-1"}', badLimits);
    assert.equal(src.ok, false);
    assert.equal(src.diagnostics[0].code, 'CEG_LIMIT_INVALID');
  }

  // Explicit 0 stays allowed and enforces the zero limit.
  const zeroRes = parseAuthoringDocument('{"a":1}', { maxSourceBytes: 0 });
  assert.equal(zeroRes.ok, false);
  assert.equal(zeroRes.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

  // Throwing getter fails closed with CEG_LIMIT_INVALID.
  const throwingLimits = {
    get maxSourceBytes() {
      throw new Error('getter boom');
    },
  };
  const getterDoc = parseAuthoringDocument('{"a":1}', throwingLimits);
  assert.equal(getterDoc.ok, false);
  assert.equal(getterDoc.diagnostics[0].code, 'CEG_LIMIT_INVALID');
  assert.equal(getterDoc.diagnostics[0].path, 'maxSourceBytes');

  // Null-prototype limits object works cleanly.
  const nullProtoLimits = Object.assign(Object.create(null), { maxSourceBytes: 5 });
  const nullProtoRes = parseAuthoringDocument('{"a":12345}', nullProtoLimits);
  assert.equal(nullProtoRes.ok, false);
  assert.equal(nullProtoRes.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});

test('parseAuthoringDocument and parseCegSource enforce default maxDepth with frozen CEG_LIMITS', () => {
  assert.equal(Object.isFrozen(CEG_LIMITS), true);
  assert.throws(() => {
    CEG_LIMITS.maxDepth = 100_000;
  }, TypeError);
  const deepJson = '['.repeat(40) + ']'.repeat(40);
  const res = parseAuthoringDocument(deepJson);
  assert.equal(res.ok, false);
  assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});

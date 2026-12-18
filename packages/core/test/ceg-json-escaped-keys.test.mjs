import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/index.js';

test('JSON authoring rejects equivalent escaped keys and reserved keys', () => {
  const duplicate = [
    String.raw`{"a":1,"\u0061":2}`,
    String.raw`{"a":1,"\u0061":2}`.replace('"a"', '"\\u0061"'),
    String.raw`{"outer":{"a":1,"\u0061":2}}`,
    String.raw`{"a\tb":1,"a\u0009b":2}`,
  ];
  for (const source of duplicate) {
    const result = parseAuthoringDocument(source);
    assert.equal(result.ok, false, source);
    assert.equal(result.diagnostics[0].code, 'CEG_DUPLICATE_KEY', source);
  }
  for (const source of [String.raw`{"\u005f_proto__":1}`, String.raw`{"constr\u0075ctor":1}`]) {
    const result = parseAuthoringDocument(source);
    assert.equal(result.ok, false, source);
    assert.equal(result.diagnostics[0].code, 'CEG_PARSE', source);
  }
  assert.equal(parseAuthoringDocument(String.raw`{"a":1,"nested":{"a":2}}`).ok, true);
  assert.equal(parseAuthoringDocument(String.raw`{"a":1,"\u0062":2}`).ok, true);
  assert.equal(parseAuthoringDocument(String.raw`{"\q":1}`).ok, false);
});

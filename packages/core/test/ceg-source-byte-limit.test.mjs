import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/index.js';

test('CEG JSON and YAML enforce the UTF-8 byte limit at the boundary', () => {
  for (const text of [
    '{"x":"a"}', '{"x":"é"}', '{"x":"日"}', '{"x":"😀"}', '{"x":"\ud800"}',
    'x: a', 'x: é', 'x: 日', 'x: 😀', 'x: \ud800',
  ]) {
    const bytes = new TextEncoder().encode(text).length;
    const exact = parseAuthoringDocument(text, { maxSourceBytes: bytes });
    assert.equal(exact.ok, true, JSON.stringify(text));
    const over = parseAuthoringDocument(text, { maxSourceBytes: bytes - 1 });
    assert.equal(over.ok, false, JSON.stringify(text));
    assert.equal(over.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED', JSON.stringify(text));
  }
});

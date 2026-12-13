import { exceedsUtf8Bytes } from '../dist/experimental/kar/authoring/utf8-limit.js';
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

test('UTF-8 size check agrees with TextEncoder for varied UTF-16 sequences', () => {
  let state = 947321;
  for (let i = 0; i < 2000; i += 1) {
    let text = '';
    for (let j = 0; j < i % 21; j += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      text += String.fromCharCode(state & 65535);
    }
    const bytes = new TextEncoder().encode(text).length;
    for (const limit of [-1, 0, Math.max(0, bytes - 1), bytes, bytes + 1]) {
      assert.equal(exceedsUtf8Bytes(text, limit), bytes > limit, `case ${i}, limit ${limit}`);
    }
  }
});

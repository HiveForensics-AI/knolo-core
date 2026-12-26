import assert from 'node:assert/strict';
import test from 'node:test';
import { emitCegSourceJson, parseAuthoringDocument, parseCegSource } from '../dist/experimental/kar/authoring/index.js';
import { validateCegSource } from '../dist/kar/authoring/index.js';

const BOM = '\uFEFF';

const yaml = `format: ceg-source-1
concepts:
  contract:
    label: Enterprise contract
  cancel:
    label: Cancellation
relations:
  - from: contract
    type: prohibits
    to: cancel
evidence:
  clause:
    source: contract.md
    namespace: legal
bindings:
  - concept: cancel
    evidence: clause
    requirements:
      - cancel-barred
    authority: 80
    validFrom: 2026-01-01
requirements:
  - cancel-barred
`;

function sourceJson() {
  const parsed = parseCegSource(yaml);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  return { json: emitCegSourceJson(parsed.source), source: parsed.source };
}

// What main returns for these YAML inputs; the JSON-only fix must not change them.
const YAML_DOUBLE_BOM = { ok: true, value: { a: 1 } };
const YAML_BOM_ONLY = { ok: false, diagnostics: [{ severity: 'error', code: 'CEG_PARSE', path: '', message: 'CEG source is empty.' }] };

function parseError(result) {
  assert.equal(result.ok, false);
  return result.diagnostics[0].code;
}

test('JSON CEG Source saved with a UTF-8 byte order mark parses like the same file without it', () => {
  const { json, source } = sourceJson();
  for (const text of [BOM + json, BOM + '\n' + json, BOM + ' \r\n' + json]) {
    const parsed = parseCegSource(text);
    assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
    assert.deepEqual(parsed.source, source);
    const validated = validateCegSource(text);
    assert.equal(validated.ok, true, JSON.stringify(validated.diagnostics));
    assert.deepEqual(validated.source, source);
  }
  assert.deepEqual(parseAuthoringDocument(BOM + '{"a":1}'), { ok: true, value: { a: 1 } });
  assert.deepEqual(parseAuthoringDocument(BOM + '[1,2]'), { ok: true, value: [1, 2] });
  assert.deepEqual(parseAuthoringDocument(BOM + '{"a":"' + BOM + 'x' + BOM + '"}'), { ok: true, value: { a: BOM + 'x' + BOM } });
});

test('only one leading mark is dropped, and only for JSON', () => {
  // A second mark, a mark after whitespace or a trailing mark is still invalid JSON.
  for (const text of [BOM + BOM + '{"a":1}', ' ' + BOM + '{"a":1}', BOM + ' ' + BOM + '{"a":1}', BOM + '{"a":1}' + BOM]) {
    assert.equal(parseError(parseAuthoringDocument(text)), 'CEG_PARSE', JSON.stringify(text));
  }
  assert.equal(parseError(parseAuthoringDocument(BOM + '{"a":1,"a":2}')), 'CEG_DUPLICATE_KEY');
  // YAML still receives the text as given.
  const { source } = sourceJson();
  const parsed = parseCegSource(BOM + yaml);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  assert.deepEqual(parsed.source, source);
  assert.deepEqual(parseAuthoringDocument(BOM + 'a: 1\n'), { ok: true, value: { a: 1 } });
  assert.deepEqual(parseAuthoringDocument(BOM + BOM + 'a: 1\n'), YAML_DOUBLE_BOM);
  assert.deepEqual(parseAuthoringDocument(BOM), YAML_BOM_ONLY);
  assert.deepEqual(parseAuthoringDocument('{"a":1}'), { ok: true, value: { a: 1 } });
});

test('the source size limit still counts the byte order mark', () => {
  const bomBytes = new TextEncoder().encode(BOM).byteLength;
  assert.equal(bomBytes, 3);
  for (const body of ['{"a":1}', 'a: 1\n']) {
    const maxSourceBytes = new TextEncoder().encode(body).byteLength;
    assert.equal(parseAuthoringDocument(body, { maxSourceBytes }).ok, true);
    assert.equal(parseError(parseAuthoringDocument(body + ' ', { maxSourceBytes })), 'CEG_LIMIT_EXCEEDED');
    assert.equal(parseError(parseAuthoringDocument(BOM + body, { maxSourceBytes })), 'CEG_LIMIT_EXCEEDED');
    assert.equal(parseError(parseAuthoringDocument(BOM + body, { maxSourceBytes: maxSourceBytes + bomBytes - 1 })), 'CEG_LIMIT_EXCEEDED');
    assert.equal(parseAuthoringDocument(BOM + body, { maxSourceBytes: maxSourceBytes + bomBytes }).ok, true);
    assert.equal(parseError(parseAuthoringDocument(BOM + body + ' ', { maxSourceBytes: maxSourceBytes + bomBytes })), 'CEG_LIMIT_EXCEEDED');
  }
});

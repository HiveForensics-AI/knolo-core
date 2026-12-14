import assert from 'node:assert/strict';
import test from 'node:test';
import { emitCegSourceJson, parseCegSource } from '../dist/experimental/kar/authoring/index.js';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/parse.js';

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

test('JSON CEG Source saved with a UTF-8 byte order mark parses like the same file without it', () => {
  const { json, source } = sourceJson();
  for (const text of [BOM + json, BOM + '\n' + json, BOM + ' \r\n' + json]) {
    const parsed = parseCegSource(text);
    assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
    assert.equal(JSON.stringify(parsed.source), JSON.stringify(source));
  }
  assert.deepEqual(parseAuthoringDocument(BOM + '{"a":1}'), { ok: true, value: { a: 1 } });
  assert.deepEqual(parseAuthoringDocument(BOM + '[1,2]'), { ok: true, value: [1, 2] });
});

test('YAML with a byte order mark and other inputs keep their current result', () => {
  const { source } = sourceJson();
  const parsed = parseCegSource(BOM + yaml);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  assert.equal(JSON.stringify(parsed.source), JSON.stringify(source));
  assert.deepEqual(parseAuthoringDocument('{"a":1}'), { ok: true, value: { a: 1 } });
  assert.deepEqual(parseAuthoringDocument('{"a":"' + BOM + 'x"}'), { ok: true, value: { a: BOM + 'x' } });
  // Only one leading mark is a byte order mark; a second one is still invalid JSON.
  const twice = parseAuthoringDocument(BOM + BOM + '{"a":1}');
  assert.equal(twice.ok, false);
  assert.equal(twice.diagnostics[0].code, 'CEG_PARSE');
  const duplicate = parseAuthoringDocument(BOM + '{"a":1,"a":2}');
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.diagnostics[0].code, 'CEG_DUPLICATE_KEY');
});

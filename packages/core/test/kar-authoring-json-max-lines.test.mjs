import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import { parseJsonText } from '../dist/experimental/kar/authoring/json.js';
import {
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('parseJsonText and parseAuthoringDocument enforce maxLines with LF, CRLF, and CR parity to YAML', () => {
  const lf = '{\n  "a": 1,\n  "b": 2\n}';
  const crlf = '{\r\n  "a": 1,\r\n  "b": 2\r\n}';
  const cr = '{\r  "a": 1,\r  "b": 2\r}';

  for (const text of [lf, crlf, cr]) {
    const rejected = parseJsonText(text, { ...CEG_LIMITS, maxLines: 3 });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
    assert.equal(rejected.diagnostics[0].message, 'Source exceeds 3 lines.');

    const accepted = parseJsonText(text, { ...CEG_LIMITS, maxLines: 4 });
    assert.equal(accepted.ok, true);
    assert.deepEqual(accepted.value, { a: 1, b: 2 });
  }

  // Trailing newline adds a line, matching parseYamlSubset split(/\r\n|\n|\r/).
  const withTrailing = '{"a":1}\n';
  assert.equal(
    parseJsonText(withTrailing, { ...CEG_LIMITS, maxLines: 1 }).ok,
    false
  );
  assert.equal(
    parseJsonText(withTrailing, { ...CEG_LIMITS, maxLines: 2 }).ok,
    true
  );

  // parseAuthoringDocument and parseCegSource now enforce maxLines on JSON too.
  const docReject = parseAuthoringDocument(lf, { maxLines: 2 });
  assert.equal(docReject.ok, false);
  assert.equal(docReject.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

  const cegJson =
    '{\n  "format": "ceg-source-1",\n  "concepts": {},\n  "evidence": {},\n  "relations": [],\n  "bindings": [],\n  "requirements": []\n}';
  const srcReject = parseCegSource(cegJson, { maxLines: 4 });
  assert.equal(srcReject.ok, false);
  assert.equal(srcReject.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  assert.equal(parseCegSource(cegJson, { maxLines: 8 }).ok, true);
});

test('parseJsonText validates own maxLines once (no TOCTOU) and preserves compatibility when omitted', () => {
  // Invalid maxLines fails closed with CEG_LIMIT_EXCEEDED.
  for (const badMaxLines of [0, -0, -5, 1.5, Number.NaN, Infinity, '4']) {
    const res = parseJsonText('{"a":1}', {
      ...CEG_LIMITS,
      maxLines: badMaxLines,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  }

  // Getter is read exactly once.
  let lineReads = 0;
  const getterLimits = {
    ...CEG_LIMITS,
    get maxLines() {
      lineReads += 1;
      return 3;
    },
  };
  const ok = parseJsonText('{\n"a":1\n}', getterLimits);
  assert.equal(ok.ok, true);
  assert.equal(lineReads, 1);

  // Direct callers passing only maxSourceBytes and maxDepth remain supported.
  const minimal = parseJsonText('{\n"a":1\n}', {
    maxSourceBytes: 1024,
    maxDepth: 8,
  });
  assert.equal(minimal.ok, true);
});

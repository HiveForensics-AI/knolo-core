import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/parse.js';
import { parseYamlSubset } from '../dist/experimental/kar/authoring/yaml.js';

test('parseYamlSubset fails closed on non-string text, invalid limits, and revoked Proxies', () => {
  for (const badText of [null, undefined, 123, {}, []]) {
    const res = parseYamlSubset(badText, CEG_LIMITS);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
  }

  const { proxy: revokedLimits, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const badLimits of [
    null,
    undefined,
    [],
    revokedLimits,
    { ...CEG_LIMITS, maxSourceBytes: Number.NaN },
    { ...CEG_LIMITS, maxSourceBytes: Number.POSITIVE_INFINITY },
    { ...CEG_LIMITS, maxSourceBytes: 0 },
    { ...CEG_LIMITS, maxSourceBytes: -10 },
    { ...CEG_LIMITS, maxSourceBytes: 12.5 },
    { ...CEG_LIMITS, maxLines: 0 },
    { ...CEG_LIMITS, maxLines: -1 },
    { ...CEG_LIMITS, maxLines: 2.5 },
    { ...CEG_LIMITS, maxDepth: Number.NaN },
    { ...CEG_LIMITS, maxDepth: Number.POSITIVE_INFINITY },
    { ...CEG_LIMITS, maxDepth: -1 },
    { ...CEG_LIMITS, maxDepth: -0 },
    { ...CEG_LIMITS, maxDepth: 1.5 },
  ]) {
    const res = parseYamlSubset('a: 1', badLimits);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  }
});

test('parseAuthoringDocument preserves maxDepth: 0 for flat YAML maps and rejects nested maps', () => {
  const flatHelper = parseYamlSubset('a: 1', { ...CEG_LIMITS, maxDepth: 0 });
  assert.equal(flatHelper.ok, true);
  assert.deepEqual(flatHelper.value, { a: 1 });

  const flat = parseAuthoringDocument('a: 1', { maxDepth: 0 });
  assert.equal(flat.ok, true);
  assert.deepEqual(flat.value, { a: 1 });

  const nested = parseAuthoringDocument('a:\n  b: 1\n', { maxDepth: 0 });
  assert.equal(nested.ok, false);
  assert.equal(nested.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});

test('one "---" line may open a YAML document', () => {
  const body = 'format: ceg-source-1\nconcepts:\n  leave:\n    label: Leave\n';
  const plain = parseAuthoringDocument(body);
  assert.equal(plain.ok, true);
  for (const opening of [
    '---\n',
    '---\r\n',
    '--- # leave policy\n',
    '# leave policy\n\n---\n',
    '\uFEFF---\n',
    '\uFEFF# leave policy\n---\n',
  ]) {
    assert.deepEqual(parseAuthoringDocument(opening + body), plain, JSON.stringify(opening));
  }
  assert.deepEqual(parseAuthoringDocument('---\n- a\n- b\n'), { ok: true, value: ['a', 'b'] });

  // It is still one document, and line numbers still count the marker.
  for (const [text, code, path] of [
    [`${body}---\n${body}`, 'CEG_YAML_UNSUPPORTED', '5'],
    [`---\n---\n${body}`, 'CEG_YAML_UNSUPPORTED', '2'],
    [`  ---\n${body}`, 'CEG_YAML_UNSUPPORTED', '1'],
    ['---\na: 1\na: 2\n', 'CEG_DUPLICATE_KEY', '3'],
    ['---\n', 'CEG_PARSE', ''],
  ]) {
    const refused = parseAuthoringDocument(text);
    assert.equal(refused.ok, false, JSON.stringify(text));
    assert.equal(refused.diagnostics[0].code, code, JSON.stringify(text));
    assert.equal(refused.diagnostics[0].path, path, JSON.stringify(text));
  }
});

test('parseYamlSubset reads limit getters once (no TOCTOU)', () => {
  let bytesReads = 0;
  let linesReads = 0;
  let depthReads = 0;
  const limits = {
    ...CEG_LIMITS,
    get maxSourceBytes() {
      bytesReads += 1;
      return 1024;
    },
    get maxLines() {
      linesReads += 1;
      return 100;
    },
    get maxDepth() {
      depthReads += 1;
      return 8;
    },
  };
  const res = parseYamlSubset('root:\n  child: ok\n', limits);
  assert.equal(res.ok, true);
  assert.deepEqual(res.value, { root: { child: 'ok' } });
  assert.equal(bytesReads, 1);
  assert.equal(linesReads, 1);
  assert.equal(depthReads, 1);
});

test('parseYamlSubset rejects unescaped inner double quotes and escaped closing double quote', () => {
  for (const bad of ['a: "abc"def"', 'a: "hello\\"', 'a: "x\\\\\\"', 'a: "first" "second"']) {
    const res = parseYamlSubset(bad, CEG_LIMITS);
    assert.equal(res.ok, false, `expected failure for ${bad}`);
    assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
  }
  const ok = parseYamlSubset('a: "escaped \\"quote\\" and \\\\ slash"', CEG_LIMITS);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { a: 'escaped "quote" and \\ slash' });
});

test('parseYamlSubset rejects stray unescaped single quotes even when doubled quotes are present', () => {
  for (const bad of ["a: 'x''y'z'", "a: 'x''''", "a: 'x'y'"]) {
    const res = parseYamlSubset(bad, CEG_LIMITS);
    assert.equal(res.ok, false, `expected failure for ${bad}`);
    assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
  }
  const ok = parseYamlSubset("a: 'it''s fine'", CEG_LIMITS);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value, { a: "it's fine" });
  const trailingEscaped = parseYamlSubset("a: 'x'''", CEG_LIMITS);
  assert.equal(trailingEscaped.ok, true);
  assert.deepEqual(trailingEscaped.value, { a: "x'" });
});

test('parseYamlSubset still rejects reserved prototype keys', () => {
  for (const key of ['__proto__', 'prototype', 'constructor']) {
    const res = parseYamlSubset(`${key}: 1`, CEG_LIMITS);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
  }
});

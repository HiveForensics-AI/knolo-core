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

test('parseYamlSubset reads the character escapes of double-quoted text', () => {
  // The bytes PyYAML writes for these labels with its default settings.
  const text = [
    'concepts:',
    '  leave:',
    '    label: "Cong\\xE9 annuel"',
    '    note: "Dur\\xE9e\\_: 5"',
    '  vacation:',
    '    label: "\\uC5F0\\uCC28 \\uD734\\uAC00 \\U0001F600" # Korean',
    '"cong\\xe9": "JSON writes a pair: \\ud83d\\ude00"',
    '"\\L\\P\\N": 1',
  ].join('\n');
  assert.deepEqual(parseYamlSubset(text, CEG_LIMITS), {
    ok: true,
    value: {
      concepts: {
        leave: { label: 'Congé annuel', note: 'Durée\u00a0: 5' },
        vacation: { label: '연차 휴가 😀' },
      },
      congé: 'JSON writes a pair: 😀',
      '\u2028\u2029\u0085': 1,
    },
  });

  for (const bad of [
    'a: "\\xE"',
    'a: "\\u00E"',
    'a: "\\u+0E9"',
    'a: "\\U0001F60"',
    'a: "\\U00110000"',
    'a: "\\0"',
    'a: "\\x00"',
    'a: "\\u0000"',
    'a: "\\ud83d"',
    'a: "\\ude00\\ud83d"',
    'a: "\\d+"',
    'a: "\\bword"',
    '"\\x5f_proto__": 1',
  ]) {
    const res = parseYamlSubset(bad, CEG_LIMITS);
    assert.equal(res.ok, false, `expected failure for ${bad}`);
    assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
  }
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

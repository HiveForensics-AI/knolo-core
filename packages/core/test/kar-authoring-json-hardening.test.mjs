import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import { parseJsonText } from '../dist/experimental/kar/authoring/json.js';

test('parseJsonText enforces maxSourceBytes using UTF-8 byte length rather than UTF-16 code units', () => {
  // '{"a":"€€€€"}' has 12 UTF-16 code units, but 20 UTF-8 bytes (each € is 3 bytes)
  const payload = '{"a":"€€€€"}';
  assert.equal(payload.length, 12);
  assert.equal(new TextEncoder().encode(payload).byteLength, 20);

  const rejected = parseJsonText(payload, {
    ...CEG_LIMITS,
    maxSourceBytes: 16,
  });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

  const accepted = parseJsonText(payload, {
    ...CEG_LIMITS,
    maxSourceBytes: 20,
  });
  assert.equal(accepted.ok, true);
  assert.deepEqual(accepted.value, { a: '€€€€' });
});

test('parseJsonText rejects depth underflow from extra closing delimiters and mismatched brackets', () => {
  const underflow = '}}}}}}{"a":{"b":{"c":1}}}';
  const res = parseJsonText(underflow, { ...CEG_LIMITS, maxDepth: 2 });
  assert.equal(res.ok, false);
  assert.equal(res.diagnostics[0].code, 'CEG_PARSE');

  const mismatched = '{"a":[1}]}';
  const res2 = parseJsonText(mismatched, CEG_LIMITS);
  assert.equal(res2.ok, false);
  assert.equal(res2.diagnostics[0].code, 'CEG_PARSE');
});

test('parseJsonText fails closed on non-string text, invalid limits, and revoked Proxies', () => {
  for (const badText of [null, undefined, 123, {}, []]) {
    const res = parseJsonText(badText, CEG_LIMITS);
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
    { ...CEG_LIMITS, maxSourceBytes: NaN },
    { ...CEG_LIMITS, maxSourceBytes: Infinity },
    { ...CEG_LIMITS, maxSourceBytes: 0 },
    { ...CEG_LIMITS, maxSourceBytes: -10 },
    { ...CEG_LIMITS, maxSourceBytes: 12.5 },
    { ...CEG_LIMITS, maxDepth: NaN },
    { ...CEG_LIMITS, maxDepth: Infinity },
    { ...CEG_LIMITS, maxDepth: 0 },
    { ...CEG_LIMITS, maxDepth: -1 },
    { ...CEG_LIMITS, maxDepth: 1.5 },
  ]) {
    const res = parseJsonText('{"a":1}', badLimits);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  }
});

test('parseJsonText reads limit getters once (no TOCTOU) and rejects reserved/duplicate keys', () => {
  let bytesReads = 0;
  let depthReads = 0;
  const limits = {
    ...CEG_LIMITS,
    get maxSourceBytes() {
      bytesReads += 1;
      return 1024;
    },
    get maxDepth() {
      depthReads += 1;
      return 8;
    },
  };
  const ok = parseJsonText('{"a":{"b":{"c":[1,2,3]}}}', limits);
  assert.equal(ok.ok, true);
  assert.equal(bytesReads, 1);
  assert.equal(depthReads, 1);

  const protoEscaped = parseJsonText(
    '{"\u005f\u005fproto\u005f\u005f":{"polluted":true}}',
    CEG_LIMITS
  );
  assert.equal(protoEscaped.ok, false);
  assert.equal(protoEscaped.diagnostics[0].code, 'CEG_PARSE');

  const dup = parseJsonText('{"a":1,"a":2}', CEG_LIMITS);
  assert.equal(dup.ok, false);
  assert.equal(dup.diagnostics[0].code, 'CEG_DUPLICATE_KEY');
});

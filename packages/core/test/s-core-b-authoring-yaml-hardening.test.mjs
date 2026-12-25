import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import { parseYamlSubset } from '../dist/experimental/kar/authoring/yaml.js';

test('parseYamlSubset rejects -0 integers, YAML anchors/aliases/tags, NUL bytes, and lone UTF-16 surrogates', () => {
  // Negative zero is preserved for downstream domain validators (e.g. CEG_INVALID_AUTHORITY)
  const negZero = parseYamlSubset('authority: -0\n', CEG_LIMITS);
  assert.equal(negZero.ok, true);
  assert.equal(Object.is(negZero.value.authority, -0), true);

  // Positive zero and normal integers still accepted
  const posZero = parseYamlSubset('authority: 0\ncount: -5\n', CEG_LIMITS);
  assert.equal(posZero.ok, true);
  assert.equal(Object.is(posZero.value.authority, 0), true);
  assert.equal(posZero.value.count, -5);

  // Anchors, aliases, and tags fail closed as CEG_YAML_UNSUPPORTED
  for (const line of ['val: &anchor foo', 'val: *alias', 'val: !!str hello']) {
    const res = parseYamlSubset(`${line}\n`, CEG_LIMITS);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_YAML_UNSUPPORTED');
  }

  // NUL bytes and lone UTF-16 surrogates rejected in keys and scalars
  for (const badYaml of [
    'key: val\u0000x\n',
    'key: "val\\u0000x"\n',
    "key: 'val\ud800x'\n",
    'key: val\udc00x\n',
    'bad\u0000key: ok\n',
    'bad\ud800key: ok\n',
  ]) {
    const res = parseYamlSubset(badYaml, CEG_LIMITS);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
  }

  // Valid surrogate pair emoji still accepted
  const validEmoji = parseYamlSubset('label: "hello \ud83d\ude80"\nitems:\n  - id: a\n    val: 1\n', CEG_LIMITS);
  assert.equal(validEmoji.ok, true);
  assert.equal(validEmoji.value.label, 'hello \ud83d\ude80');
  assert.deepEqual(validEmoji.value.items, [{ id: 'a', val: 1 }]);
});

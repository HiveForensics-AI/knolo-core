import assert from 'node:assert/strict';
import test from 'node:test';
import { parseYamlSubset } from '../dist/experimental/kar/authoring/yaml.js';

test('parseYamlSubset rejects exotic built-ins and inherited fields in limits', () => {
  const validLimits = { maxSourceBytes: 1024, maxLines: 50, maxDepth: 8 };
  assert.equal(parseYamlSubset('a: 1\n', validLimits).ok, true);

  const inherited = Object.create(validLimits);
  const resInherited = parseYamlSubset('a: 1\n', inherited);
  assert.equal(resInherited.ok, false);
  assert.equal(resInherited.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

  const reparentedDate = Object.assign(new Date(), validLimits);
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  const resDate = parseYamlSubset('a: 1\n', reparentedDate);
  assert.equal(resDate.ok, false);
  assert.equal(resDate.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

  const reparentedMap = Object.assign(new Map(), validLimits);
  Object.setPrototypeOf(reparentedMap, null);
  const resMap = parseYamlSubset('a: 1\n', reparentedMap);
  assert.equal(resMap.ok, false);
  assert.equal(resMap.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});

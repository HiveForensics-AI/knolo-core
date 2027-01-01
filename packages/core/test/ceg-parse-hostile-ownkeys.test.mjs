import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('parseAuthoringDocument and parseCegSource return CEG_LIMIT_INVALID when limits ownKeys throws', () => {
  const hostile = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys boom');
      },
    }
  );
  const doc = parseAuthoringDocument('{"a":1}', hostile);
  assert.equal(doc.ok, false);
  assert.equal(doc.diagnostics[0].code, 'CEG_LIMIT_INVALID');

  const src = parseCegSource('{"format":"ceg-source-1"}', hostile);
  assert.equal(src.ok, false);
  assert.equal(src.diagnostics[0].code, 'CEG_LIMIT_INVALID');
});

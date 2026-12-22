import assert from 'node:assert/strict';
import test from 'node:test';
import { parseJsonText } from '../dist/experimental/kar/authoring/json.js';

test('parseJsonText rejects reparented exotic built-ins as limits objects', () => {
  const ok = parseJsonText('{"a": 1}', { maxSourceBytes: 1024, maxDepth: 8 });
  assert.equal(ok.ok, true);

  for (const ctor of [() => new Date(), () => new Map(), () => new Set(), () => new RegExp('a')]) {
    const exotic = Object.assign(ctor(), { maxSourceBytes: 1024, maxDepth: 8 });
    Object.setPrototypeOf(exotic, Object.prototype);
    const res = parseJsonText('{"a": 1}', exotic);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  }
});

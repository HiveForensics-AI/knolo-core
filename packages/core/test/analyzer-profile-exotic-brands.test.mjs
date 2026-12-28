import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from '../dist/analyzer.js';

test('analyzerProfileDigest rejects reparented exotic built-in objects', () => {
  const valid = resolveAnalyzerProfile();
  assert.match(analyzerProfileDigest(valid), /^sha256-[0-9a-f]{64}$/);

  for (const ctor of [() => new Date(), () => new Map(), () => new Set(), () => new RegExp('a')]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    Object.assign(exotic, valid);
    assert.throws(() => analyzerProfileDigest(exotic), /Invalid analyzer profile/);
  }
});

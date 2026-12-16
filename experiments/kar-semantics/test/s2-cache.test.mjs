import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileWithModel } from '../src/s2.mjs';

test('compileWithModel skips malformed cache lines instead of throwing', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 's2-cache-'));
  const cacheFile = path.join(dir, 'cache.jsonl');
  writeFileSync(cacheFile, 'not json\n{"key":"x","value":{}}\n');

  const result = await compileWithModel([], () => [], { cacheFile });
  assert.equal(result.calls, 0);
  assert.equal(result.cacheHits, 0);
  assert.deepEqual(result.artifact.claims, []);
  assert.deepEqual(result.artifact.edges, []);
});

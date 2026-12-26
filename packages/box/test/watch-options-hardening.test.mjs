import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';
import { watchBox } from '../dist/watch.js';

const dummyConfig = {
  version: 1,
  output: '/tmp/nonexistent-knolo-box-watch-test',
  scopes: {
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
    files: { roots: [] },
  },
};

test('watchBox rejects non-plain options, -0 durations, and non-function hooks fail-fast', async () => {
  await assert.rejects(
    () => watchBox(dummyConfig, null),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(dummyConfig, []),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(dummyConfig, { debounceMs: -0 }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(dummyConfig, { intervalMs: -0 }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(dummyConfig, { onLog: 'not-a-fn' }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(dummyConfig, { now: 123 }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  await assert.rejects(
    () => watchBox(dummyConfig, { onRebuild: {} }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
});

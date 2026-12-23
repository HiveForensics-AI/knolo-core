import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { watchBox, watchRoots } from '../dist/watch.js';

function makeConfig(roots) {
  return {
    output: path.resolve('out'),
    grokHome: path.resolve('grok'),
    agents: ['box'],
    scopes: {
      files: { roots },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
}

test('watchBox rejects -0 debounceMs and intervalMs', async () => {
  const cfg = makeConfig([]);
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () => watchBox(cfg, { debounceMs: -0, signal: controller.signal }),
    /BOX_CONFIG|--debounce/
  );
  await assert.rejects(
    () => watchBox(cfg, { intervalMs: -0, signal: controller.signal }),
    /BOX_CONFIG|--interval/
  );
});

test('watchRoots validates config, rejects sparse/NUL roots, and deduplicates case-insensitively on Windows', () => {
  assert.throws(() => watchRoots(null), /Box config must be an object/);
  assert.throws(() => watchRoots(makeConfig(['bad\0root'])), /NUL-free path/);

  const sparse = ['a', , 'b'];
  assert.throws(() => watchRoots(makeConfig(sparse)), /must not be sparse/);

  if (process.platform === 'win32') {
    const base = path.resolve('KnoloWatchCaseDir');
    const deduped = watchRoots(makeConfig([base, base.toLowerCase(), base.toUpperCase()]));
    assert.equal(deduped.length, 1);
  }
});

test('watchBox isolates throwing onLog callback during shutdown', async () => {
  const cfg = makeConfig([]);
  const controller = new AbortController();
  const promise = watchBox(cfg, {
    debounceMs: 5,
    intervalMs: 0,
    signal: controller.signal,
    onLog() {
      controller.abort();
      throw new Error('logger boom');
    },
  });
  await promise;
});

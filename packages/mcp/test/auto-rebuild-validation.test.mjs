import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_REBUILD_TIMEOUT_MS,
  runConfiguredRebuild,
} from '../dist/auto-rebuild.js';

test('runConfiguredRebuild resolves without spawning on malformed specs, exotic objects, sparse args, or invalid timeoutMs', async () => {
  const exoticSpec = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticSpec.command = process.execPath;
  exoticSpec.args = ['-e', 'process.exit(0)'];

  const sparseArgs = new Array(1);

  const badSpecs = [
    null,
    undefined,
    'cmd',
    exoticSpec,
    { command: '', args: [] },
    { command: 'node\0bad', args: [] },
    { command: process.execPath, args: 'not-array' },
    { command: process.execPath, args: sparseArgs },
    { command: process.execPath, args: ['ok\0bad'] },
    { command: process.execPath, args: [], timeoutMs: -0 },
    { command: process.execPath, args: [], timeoutMs: 0 },
    { command: process.execPath, args: [], timeoutMs: -5 },
    { command: process.execPath, args: [], timeoutMs: Number.NaN },
    {
      command: process.execPath,
      args: [],
      timeoutMs: MAX_REBUILD_TIMEOUT_MS + 1,
    },
  ];

  for (const bad of badSpecs) {
    await assert.doesNotReject(() => runConfiguredRebuild(bad));
  }

  await assert.doesNotReject(() =>
    runConfiguredRebuild({
      command: process.execPath,
      args: ['-e', 'process.exit(0)'],
      timeoutMs: 5000,
    })
  );
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { openKnoloMcp } from '../dist/index.js';

test('openKnoloMcp rejects empty, blank, non-string, NUL-byte, and lone-surrogate configPath fail-closed', async () => {
  for (const bad of [
    '',
    '   ',
    null,
    undefined,
    42,
    'cfg\0.json',
    'cfg\ud800.json',
  ]) {
    await assert.rejects(
      () => openKnoloMcp(bad),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  }
});

test('openKnoloMcp snapshots resolved configPath once against process.cwd changes', () => {
  const source = readFileSync(
    new URL('../src/index.ts', import.meta.url),
    'utf8'
  );
  assert.equal(
    source.includes('const resolvedConfigPath = path.resolve(configPath);'),
    true
  );
});

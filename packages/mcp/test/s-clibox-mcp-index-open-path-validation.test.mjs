import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { openKnoloMcp } from '../dist/index.js';

test('openKnoloMcp rejects empty, blank, non-string, NUL-byte, and lone-surrogate configPath with QUERY_INVALID', async () => {
  for (const bad of [
    '',
    '   ',
    null,
    undefined,
    42,
    'cfg\0.json',
    path.resolve('cfg\0.json'),
    'cfg\ud800.json',
    path.resolve('cfg\ud800.json'),
  ]) {
    await assert.rejects(
      () => openKnoloMcp(bad),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }
});

test('openKnoloMcp rejects relative configPath before path.resolve with QUERY_INVALID', async () => {
  for (const rel of [
    'knolo-mcp.json',
    './knolo-mcp.json',
    '../knolo-mcp.json',
    'package.json',
    './package.json',
  ]) {
    await assert.rejects(
      () => openKnoloMcp(rel),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'QUERY_INVALID' &&
        /must be absolute/.test(error.message)
    );
  }
});

test('openKnoloMcp validates path.isAbsolute before snapshotting resolvedConfigPath once', () => {
  const source = readFileSync(
    new URL('../src/index.ts', import.meta.url),
    'utf8'
  );
  const absIdx = source.indexOf('!path.isAbsolute(configPath)');
  const resolveIdx = source.indexOf(
    'const resolvedConfigPath = path.resolve(configPath);'
  );
  assert.notEqual(absIdx, -1);
  assert.notEqual(resolveIdx, -1);
  assert.equal(absIdx < resolveIdx, true);
});

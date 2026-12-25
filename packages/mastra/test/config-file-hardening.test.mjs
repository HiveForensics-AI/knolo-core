import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadKnoloMastraConfigFile } from '../dist/index.js';

test('loadKnoloMastraConfigFile rejects NUL paths, directories, and oversized config files', async () => {
  await assert.rejects(() => loadKnoloMastraConfigFile(null), /path must be absolute/i);
  await assert.rejects(() => loadKnoloMastraConfigFile('/tmp/bad\0.json'), /path must be absolute/i);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-mastra-cfg-'));
  try {
    await assert.rejects(() => loadKnoloMastraConfigFile(dir), /regular file/i);
    const big = path.join(dir, 'oversized.json');
    writeFileSync(big, ' '.repeat(1024 * 1024 + 8));
    await assert.rejects(() => loadKnoloMastraConfigFile(big), /exceeds 1048576 bytes/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

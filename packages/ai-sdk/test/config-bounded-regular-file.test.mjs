import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadKnoloAiSdkConfigFile } from '../dist/config.js';

test('loadKnoloAiSdkConfigFile enforces regular file, bounded size, and NUL-free path checks', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-ai-sdk-cfg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // Non-string or NUL-byte path fails closed with QUERY_INVALID
  await assert.rejects(
    () => loadKnoloAiSdkConfigFile(null),
    /path must be absolute/
  );
  await assert.rejects(
    () => loadKnoloAiSdkConfigFile(path.join(dir, 'a\0b.json')),
    /path must be absolute/
  );

  // Directory fails closed as not a regular file
  const subdir = path.join(dir, 'subdir');
  await mkdir(subdir);
  await assert.rejects(
    () => loadKnoloAiSdkConfigFile(subdir),
    /not a regular file/
  );

  // Oversized file (> 1 MiB) fails closed before reading unbounded bytes
  const bigFile = path.join(dir, 'oversized.json');
  await writeFile(bigFile, Buffer.alloc(1024 * 1024 + 32, 0x20));
  await assert.rejects(
    () => loadKnoloAiSdkConfigFile(bigFile),
    /exceeds maximum size/
  );
});

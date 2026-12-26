import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadKnoloOpenAIAgentsConfigFile } from '../dist/config.js';

test('loadKnoloOpenAIAgentsConfigFile enforces regular file, bounded size, and NUL-free path checks', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-openai-agents-cfg-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // Non-string or NUL-byte path fails closed with QUERY_INVALID
  await assert.rejects(
    () => loadKnoloOpenAIAgentsConfigFile(null),
    /path must be absolute/
  );
  await assert.rejects(
    () => loadKnoloOpenAIAgentsConfigFile(path.join(dir, 'a\0b.json')),
    /path must be absolute/
  );

  // Directory fails closed as not a regular file
  const subdir = path.join(dir, 'subdir');
  await mkdir(subdir);
  await assert.rejects(
    () => loadKnoloOpenAIAgentsConfigFile(subdir),
    /not a regular file/
  );

  // Oversized file (> 1 MiB) fails closed before reading unbounded bytes
  const bigFile = path.join(dir, 'oversized.json');
  await writeFile(bigFile, Buffer.alloc(1024 * 1024 + 32, 0x20));
  await assert.rejects(
    () => loadKnoloOpenAIAgentsConfigFile(bigFile),
    /exceeds maximum size/
  );
});

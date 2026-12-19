import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MAX_FILE_BYTES, scanWorkspace } from '../dist/scan.js';

test('scanWorkspace rejects invalid UTF-8 source files and oversized files before reading', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-scan-'));
  try {
    // 1. Invalid UTF-8 byte in a .ts source file fails closed.
    const badUtf8Dir = path.join(dir, 'bad-utf8');
    await mkdir(badUtf8Dir, { recursive: true });
    await writeFile(
      path.join(badUtf8Dir, 'broken.ts'),
      Buffer.from([
        ...Buffer.from('export const x = "', 'utf8'),
        0xff,
        ...Buffer.from('";\n', 'utf8'),
      ])
    );
    await assert.rejects(
      () => scanWorkspace(badUtf8Dir),
      (err) => err && err.code === 'CODE_INVALID_UTF8'
    );

    // 2. Oversized file is rejected with CODE_FILE_TOO_LARGE.
    const bigDir = path.join(dir, 'big');
    await mkdir(bigDir, { recursive: true });
    await writeFile(
      path.join(bigDir, 'huge.ts'),
      Buffer.alloc(MAX_FILE_BYTES + 1, 0x20)
    );
    await assert.rejects(
      () => scanWorkspace(bigDir),
      (err) => err && err.code === 'CODE_FILE_TOO_LARGE'
    );

    // 3. Valid UTF-8 TypeScript file still scans cleanly.
    const goodDir = path.join(dir, 'good');
    await mkdir(goodDir, { recursive: true });
    await writeFile(
      path.join(goodDir, 'ok.ts'),
      'export function greet(name: string) { return `hello ${name}`; }\n',
      'utf8'
    );
    const chunks = await scanWorkspace(goodDir);
    assert.ok(chunks.some((c) => c.name === 'greet'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

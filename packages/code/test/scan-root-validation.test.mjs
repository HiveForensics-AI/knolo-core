import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as code from '../dist/index.js';

const tempDirs = [];

async function makeTemp() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-scan-root-'));
  tempDirs.push(dir);
  return dir;
}

test.after(async () => {
  await Promise.all(
    tempDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

test('scanWorkspace fails closed with CODE_QUERY on blank, NUL, missing, or file roots', async () => {
  for (const badRoot of ['', '   ', 'dir\0bad', null, 123]) {
    await assert.rejects(code.scanWorkspace(badRoot), (error) => {
      assert.equal(error.code, 'CODE_QUERY');
      return true;
    });
  }

  const dir = await makeTemp();
  const missing = path.join(dir, 'does-not-exist');
  await assert.rejects(code.scanWorkspace(missing), (error) => {
    assert.equal(error.code, 'CODE_QUERY');
    return true;
  });

  const filePath = path.join(dir, 'single.ts');
  await writeFile(filePath, 'export const value = 1;\n', 'utf8');
  await assert.rejects(code.scanWorkspace(filePath), (error) => {
    assert.equal(error.code, 'CODE_QUERY');
    return true;
  });

  // Valid directory root continues to scan normally.
  const chunks = await code.scanWorkspace(dir);
  assert.ok(chunks.some((chunk) => chunk.name === 'value'));
});

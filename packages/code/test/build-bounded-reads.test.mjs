import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as code from '../dist/index.js';

const tempDirs = [];

async function makeTemp() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-bounded-'));
  tempDirs.push(dir);
  return dir;
}

test.after(async () => {
  await Promise.all(
    tempDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

test('loadCodeImage rejects oversized or symlinked pin/pack files and still loads valid images', async () => {
  const dir = await makeTemp();
  await writeFile(
    path.join(dir, 'sample.ts'),
    'export function calc(x: number) { return x * 2; }\n'
  );
  const pin = await code.buildCodeImage(dir);
  const loaded = await code.loadCodeImage(dir);
  assert.equal(loaded.pin.fileSha256, pin.fileSha256);

  const pinPath = path.join(dir, '.knolo', code.PIN_NAME);
  const packPath = path.join(dir, '.knolo', code.PACK_NAME);

  // Oversized pin fails closed with CODE_PIN_MISMATCH before JSON parsing.
  await writeFile(pinPath, ' '.repeat(code.MAX_PIN_BYTES + 1), 'utf8');
  await assert.rejects(code.loadCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PIN_MISMATCH');
    return true;
  });

  // Restore valid pin, then replace pack with a directory (non-regular file).
  await code.buildCodeImage(dir);
  await unlink(packPath);
  await mkdir(packPath);
  await assert.rejects(code.loadCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PACK_INVALID');
    return true;
  });
  await rm(packPath, { recursive: true, force: true });

  // Symlinked pin file is refused fail-closed.
  await code.buildCodeImage(dir);
  const outsidePin = path.join(dir, 'outside.pin.json');
  await writeFile(outsidePin, JSON.stringify(pin), 'utf8');
  await unlink(pinPath);
  try {
    await symlink(outsidePin, pinPath);
  } catch (error) {
    if (error && (error.code === 'EPERM' || error.code === 'EACCES')) return;
    throw error;
  }
  await assert.rejects(code.loadCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PIN_MISMATCH');
    return true;
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { npmCommand, verifyGeneratedPack } from './generate-seed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'generate-seed.mjs');

test('npmCommand selects npm.cmd on win32 and npm elsewhere', () => {
  assert.equal(npmCommand('win32'), 'npm.cmd');
  assert.equal(npmCommand('linux'), 'npm');
  assert.equal(npmCommand('darwin'), 'npm');
});

test('verifyGeneratedPack rejects missing paths, directories, and 0-byte files', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-gen-seed-'));
  try {
    assert.throws(
      () => verifyGeneratedPack(path.join(dir, 'missing.knolo')),
      /Expected non-empty pack file/
    );

    const dirPath = path.join(dir, 'dir.knolo');
    mkdirSync(dirPath);
    assert.throws(
      () => verifyGeneratedPack(dirPath),
      /Expected non-empty pack file/
    );

    const emptyPath = path.join(dir, 'empty.knolo');
    writeFileSync(emptyPath, '', 'utf8');
    assert.throws(
      () => verifyGeneratedPack(emptyPath),
      /Expected non-empty pack file/
    );

    const validPath = path.join(dir, 'valid.knolo');
    writeFileSync(validPath, 'KNOLO', 'utf8');
    verifyGeneratedPack(validPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('generate-seed CLI handles --help and rejects unknown args without wiping .data', () => {
  const dataDir = path.join(HERE, '.data');
  const existed = existsSync(dataDir);
  const sentinel = path.join(dataDir, '.test-sentinel');
  if (!existed) mkdirSync(dataDir, { recursive: true });
  writeFileSync(sentinel, 'keep', 'utf8');
  try {
    const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], {
      encoding: 'utf8',
    });
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.match(helpRes.stdout, /Usage:/);
    assert.equal(readFileSync(sentinel, 'utf8'), 'keep');

    const badRes = spawnSync(process.execPath, [SCRIPT, '--unknown'], {
      encoding: 'utf8',
    });
    assert.notEqual(badRes.status, 0);
    assert.match(badRes.stderr, /Usage:/);
    assert.equal(readFileSync(sentinel, 'utf8'), 'keep');
  } finally {
    rmSync(sentinel, { force: true });
    if (!existed) rmSync(dataDir, { recursive: true, force: true });
  }
});

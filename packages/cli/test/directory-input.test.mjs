import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readUserFile } from '../bin/read-user-file.mjs';

const cliPath = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));

function scratch(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-directory-input-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, 'pack'));
  return dir;
}

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

test('readUserFile names a directory and rethrows every other error', (t) => {
  const dir = scratch(t);
  const sub = path.join(dir, 'pack');
  const previous = process.cwd();
  process.chdir(dir);
  try {
    assert.throws(
      () => readUserFile(sub),
      (error) =>
        error.message === 'pack is a directory, not a file.' &&
        error.cause?.code === 'EISDIR'
    );
  } finally {
    process.chdir(previous);
  }
  // A path above the working directory is shown as it was given.
  assert.throws(
    () => readUserFile(sub),
    (error) => error.message === `${sub} is a directory, not a file.`
  );
  assert.throws(
    () => readUserFile(path.join(dir, 'missing.bin')),
    (error) => error.code === 'ENOENT'
  );
  const file = path.join(dir, 'note.txt');
  writeFileSync(file, 'hello');
  assert.deepEqual(readUserFile(file), Buffer.from('hello'));
  assert.equal(readUserFile(file, 'utf8'), 'hello');
});

test('commands that read a pack, image, receipt or sidecar name a directory', (t) => {
  const dir = scratch(t);
  const commands = [
    ['inspect', 'pack'],
    ['verify', 'pack'],
    ['diff', 'pack', 'pack'],
    ['migrate', 'pack', '--out', 'out.knolo'],
    ['v5', 'info', 'pack'],
    ['v5', 'compress', 'pack', '--out', 'out.v5'],
    ['v5', 'decompress', 'pack', '--out', 'out.v5'],
    ['v5', 'query', 'pack', 'billing'],
    ['query', 'billing', '--pack', 'pack'],
    ['semantic:inspect', '--sidecar', 'pack'],
    ['semantic:validate', '--pack', 'pack', '--sidecar', 'pack', '--model', 'm'],
    ['semantic:index', '--pack', 'pack', '--out', 'index.json', '--model', 'm'],
  ];
  for (const args of commands) {
    const result = run(args, dir);
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.stdout, '', args.join(' '));
    assert.equal(
      result.stderr.trim(),
      'knolo: pack is a directory, not a file.',
      args.join(' ')
    );
  }
  // A directory given by absolute path is reported by that path.
  const absolute = run(['inspect', path.join(dir, 'pack')], dir);
  assert.equal(absolute.status, 1);
  assert.equal(
    absolute.stderr.trim(),
    'knolo: pack is a directory, not a file.'
  );
});

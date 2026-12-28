import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

function run(args, cwd) {
  const res = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('semantic:validate names a missing pack or sidecar file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-semantic-validate-'));

  // Missing pack file.
  const res = run(
    [
      'semantic:validate',
      '--pack',
      'missing.knolo',
      '--sidecar',
      'sidecar.json',
      '--model',
      'm',
    ],
    dir
  );
  assert.equal(res.status, 1);
  assert.match(
    res.stderr,
    /SEMANTIC_PACK: missing\.knolo is not a readable pack file \(ENOENT\)/
  );

  // Valid pack file present, sidecar missing.
  const pack = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../conformance/packs/verified-v4.knolo'
  );
  const resSidecar = run(
    [
      'semantic:validate',
      '--pack',
      pack,
      '--sidecar',
      path.join(dir, 'missing-sidecar.json'),
      '--model',
      'm',
    ],
    dir
  );
  assert.equal(resSidecar.status, 1);
  assert.match(
    resSidecar.stderr,
    /SEMANTIC_SIDECAR: .*missing-sidecar\.json is not a readable sidecar file \(ENOENT\)/
  );

  // A directory where the pack file is expected.
  const packDir = path.join(dir, 'pack-dir');
  mkdirSync(packDir);
  const resDir = run(
    [
      'semantic:validate',
      '--pack',
      packDir,
      '--sidecar',
      path.join(dir, 'sidecar.json'),
      '--model',
      'm',
    ],
    dir
  );
  assert.equal(resDir.status, 1);
  assert.match(
    resDir.stderr,
    /SEMANTIC_PACK: .*pack-dir is not a readable pack file \(EISDIR\)/
  );
});

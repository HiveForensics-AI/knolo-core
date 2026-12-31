import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

function run(args, cwd, env = {}) {
  const res = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('knolo icp commands name a missing dfx binary', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-icp-dfx-'));
  // No dfx binary exists in the test environment PATH.
  const res = run(['icp', 'info', '--canister', 'knolo-test'], dir, {
    PATH: path.dirname(process.execPath),
  });
  assert.equal(res.status, 1);
  assert.match(
    res.stderr,
    /ICP_DFX: the dfx CLI is not installed or not on PATH \(tried "dfx"/
  );

  const clear = run(['icp', 'clear', '--canister', 'knolo-test'], dir, {
    PATH: path.dirname(process.execPath),
  });
  assert.equal(clear.status, 1);
  assert.match(
    clear.stderr,
    /ICP_DFX: the dfx CLI is not installed or not on PATH \(tried "dfx"/
  );
});

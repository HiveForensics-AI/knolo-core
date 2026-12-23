import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliBin = path.resolve(__dirname, '..', 'bin', 'knolo.mjs');

function runKnolo(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

test('knolo icp subcommands reject unknown flags, duplicate flags, empty values, extra positionals, and directory upload paths', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-icp-args-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const cases = [
    [['icp', 'init', '--bogus'], /Unknown flag for icp init: --bogus/],
    [['icp', 'init', 'a', 'b'], /Unexpected argument for icp init: b/],
    [['icp', 'build-pack', 'docs', '--out', 'a.knolo', '--out', 'b.knolo'], /Duplicate flag for icp build-pack: --out/],
    [['icp', 'build-pack', 'docs', '--out', '   '], /Missing value for --out/],
    [['icp', 'build-pack', 'docs', 'extra', '--out', 'a.knolo'], /Unexpected argument for icp build-pack: extra/],
    [['icp', 'build-pack', 'docs', '--out', 'a.knolo', '--canister', 'x'], /Unknown flag for icp build-pack: --canister/],
    [['icp', 'upload', dir, '--canister', 'c1'], /Pack path is not a file/],
    [['icp', 'upload', 'a.knolo', 'b.knolo', '--canister', 'c1'], /Unexpected argument for icp upload: b\.knolo/],
    [['icp', 'upload', 'a.knolo', '--canister', 'c1', '--k', '5'], /Unknown flag for icp upload: --k/],
    [['icp', 'health', '--canister', 'c1', 'stray'], /Unexpected argument for icp health: stray/],
    [['icp', 'health', '--canister', 'c1', '--k', '5'], /Unknown flag for icp health: --k/],
    [['icp', 'info', '--canister', 'c1', 'stray'], /Unexpected argument for icp info: stray/],
    [['icp', 'clear', '--canister', 'c1', '--out', 'x'], /Unknown flag for icp clear: --out/],
    [['icp', 'query', 'hello', '--canister', 'c1', '--canister', 'c2'], /Duplicate flag for icp query: --canister/],
  ];

  for (const [args, pattern] of cases) {
    const res = runKnolo(args, dir);
    assert.notEqual(res.status, 0, `${args.join(' ')} should fail`);
    assert.match(res.stderr, pattern, `stderr for ${args.join(' ')}`);
  }
});

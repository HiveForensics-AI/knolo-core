import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const scriptPath = path.join(
  repoRoot,
  'packages/core/scripts/benchmark-vqf-events.mjs'
);

function runScript(args, cwd) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('benchmark-vqf-events rejects flag/blank --output values, rejects existing output upfront, and creates missing parent dirs', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-vqf-events-'));
  try {
    for (const bad of ['--help', '-x', '', '   ']) {
      assert.throws(
        () => runScript(['--output', bad], dir),
        /Usage: node packages\/core\/scripts\/benchmark-vqf-events\.mjs --output new-report\.json/
      );
    }
    assert.equal(existsSync(path.join(dir, '--help')), false);

    const existing = path.join(dir, 'existing.json');
    writeFileSync(existing, '{}\n', 'utf8');
    assert.throws(
      () => runScript(['--output', existing], dir),
      /Output report already exists:/
    );

    const nestedOut = path.join(dir, 'nested/sub/report.json');
    const out = runScript(['--output', nestedOut], dir);
    assert.match(out, /Saved /);
    const report = JSON.parse(readFileSync(nestedOut, 'utf8'));
    assert.equal(Array.isArray(report.cases), true);
    assert.ok(report.cases.length > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

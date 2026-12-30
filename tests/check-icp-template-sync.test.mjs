import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/check-icp-template-sync.sh');

function findBash() {
  if (process.platform !== 'win32') return 'bash';
  for (const candidate of [
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return 'bash';
}

const bashBin = findBash();
const bashEnv =
  process.platform === 'win32' && existsSync('C:\\Program Files\\Git\\usr\\bin')
    ? {
        ...process.env,
        PATH: `C:\\Program Files\\Git\\usr\\bin;${process.env.PATH ?? ''}`,
      }
    : process.env;

function makeMockRepo(karDrift = false, missingKite = false) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-icp-sync-'));
  const files = [
    ['packages/icp-canister/src/lib.rs', 'pub fn canister() {}\n'],
    ['packages/icp-canister/knolo_icp.did', 'service : {}\n'],
    ['packages/core-rust/src/lib.rs', 'pub mod kar; pub mod kite;\n'],
    ['packages/core-rust/src/kar/model.rs', 'pub struct Model;\n'],
    ['packages/core-rust/src/kite/mod.rs', 'pub fn kite() {}\n'],
  ];
  const tplBase = 'packages/cli/templates/icp-knowledge-canister/canisters';
  const copies = [
    [`${tplBase}/knolo-icp-canister/src/lib.rs`, 'pub fn canister() {}\n'],
    [`${tplBase}/knolo-icp-canister/knolo_icp.did`, 'service : {}\n'],
    [`${tplBase}/knolo-core-rust/src/lib.rs`, 'pub mod kar; pub mod kite;\n'],
    [
      `${tplBase}/knolo-core-rust/src/kar/model.rs`,
      karDrift ? 'pub struct DriftedModel;\n' : 'pub struct Model;\n',
    ],
  ];
  if (!missingKite) {
    copies.push([
      `${tplBase}/knolo-core-rust/src/kite/mod.rs`,
      'pub fn kite() {}\n',
    ]);
  }
  for (const [rel, content] of [...files, ...copies]) {
    const full = path.join(dir, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  copyFileSync(
    scriptPath,
    path.join(dir, 'scripts/check-icp-template-sync.sh')
  );
  return dir;
}

test('check-icp-template-sync detects drift in core-rust submodules (kar/*.rs, kite/mod.rs)', () => {
  const synced = makeMockRepo(false, false);
  try {
    const out = execFileSync(
      bashBin,
      [path.join(synced, 'scripts/check-icp-template-sync.sh')],
      { env: bashEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    assert.match(out, /ICP template sources match/);
  } finally {
    rmSync(synced, { recursive: true, force: true });
  }

  const drifted = makeMockRepo(true, false);
  try {
    const res = spawnSync(
      bashBin,
      [path.join(drifted, 'scripts/check-icp-template-sync.sh')],
      { env: bashEnv, encoding: 'utf8' }
    );
    assert.notEqual(res.status, 0, 'Expected drift in kar/model.rs to fail');
    assert.match(res.stderr, /Drift detected|out of sync/i);
  } finally {
    rmSync(drifted, { recursive: true, force: true });
  }

  const missing = makeMockRepo(false, true);
  try {
    const res = spawnSync(
      bashBin,
      [path.join(missing, 'scripts/check-icp-template-sync.sh')],
      { env: bashEnv, encoding: 'utf8' }
    );
    assert.notEqual(res.status, 0, 'Expected missing kite/mod.rs to fail');
    assert.match(res.stderr, /Drift detected|out of sync/i);
  } finally {
    rmSync(missing, { recursive: true, force: true });
  }
});

test('check-icp-template-sync passes on the repository and rejects unexpected CLI args', () => {
  const out = execFileSync(bashBin, [scriptPath], {
    cwd: repoRoot,
    env: bashEnv,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.match(out, /ICP template sources match/);

  const bad = spawnSync(bashBin, [scriptPath, '--unknown'], {
    cwd: repoRoot,
    env: bashEnv,
    encoding: 'utf8',
  });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Usage: bash scripts\/check-icp-template-sync\.sh/);
});

// Rebuild the fictional clinic starter pack and check deterministic artifacts.
// Usage: node examples/clinic-starter-pack/build.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const skills = path.join(here, 'skills');
const verification = path.join(here, 'verification');
const files = ['skills.v5', 'pins.json', 'policy.json', 'export-report.json'];
const work = mkdtempSync(path.join(os.tmpdir(), 'knolo-clinic-build-'));

function run(bin, args, cwd, publisher) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, HOME: publisher, USERPROFILE: publisher },
  });
  if (result.error || result.status !== 0) {
    process.stderr.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    throw result.error ?? new Error(`${path.basename(bin)} ${args[0]} failed`);
  }
}

function buildOnce(label) {
  const root = path.join(work, label);
  const publisher = path.join(root, 'publisher');
  const configPath = path.join(root, 'box.config.json');
  const managed = path.join(root, 'managed-skills');
  const exported = path.join(root, 'verification');
  mkdirSync(managed, { recursive: true });
  mkdirSync(exported, { recursive: true });

  run(
    boxBin,
    [
      'init',
      '--config',
      configPath,
      '--skills',
      skills,
      '--managed-skills',
      managed,
      '--agent',
      'publisher',
    ],
    repo,
    publisher
  );
  run(boxBin, ['build', '--config', configPath], repo, publisher);
  run(
    cliBin,
    ['verify', path.join(publisher, '.knolo/box/skills.v5')],
    repo,
    publisher
  );
  run(
    boxBin,
    [
      'export',
      '--config',
      configPath,
      '--out',
      exported,
      '--license',
      'Apache-2.0',
    ],
    repo,
    publisher
  );

  copyFileSync(
    path.join(publisher, '.knolo/box/pins.json'),
    path.join(exported, 'pins.json')
  );
  copyFileSync(
    path.join(publisher, '.knolo/box/policy.json'),
    path.join(exported, 'policy.json')
  );

  // builtAt is wall-clock metadata and does not affect the pinned image.
  const pinsPath = path.join(exported, 'pins.json');
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  for (const pin of Object.values(pins.scopes ?? {})) delete pin.builtAt;
  writeFileSync(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);

  const reportPath = path.join(exported, 'export-report.json');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  for (const image of report.images ?? []) {
    if (image.path) image.path = `verification/${image.scope}.v5`;
  }
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return exported;
}

try {
  const first = buildOnce('first');
  const second = buildOnce('second');
  for (const name of files) {
    assert.deepEqual(
      readFileSync(path.join(first, name)),
      readFileSync(path.join(second, name)),
      `${name} must rebuild byte-for-byte`
    );
  }
  mkdirSync(verification, { recursive: true });
  for (const name of files) {
    copyFileSync(path.join(first, name), path.join(verification, name));
  }
  const pins = JSON.parse(readFileSync(path.join(first, 'pins.json'), 'utf8'));
  console.log(
    JSON.stringify(
      {
        ok: true,
        filesComparedByteForByte: files,
        sha256: pins.scopes.skills.sha256,
        stateRoot: pins.scopes.skills.stateRoot,
      },
      null,
      2
    )
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}

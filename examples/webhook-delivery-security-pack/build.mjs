// Rebuild the Webhook Delivery Security Pack, export the pinned V5 image
// under Apache-2.0, and verify byte-for-byte deterministic reproducibility.
// Usage: node examples/webhook-delivery-security-pack/build.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
const exportDir = path.join(here, 'verification');

function run(bin, args, homeDir) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir },
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result.stdout;
}

function buildInto(homeDir, outDir) {
  const configPath = path.join(homeDir, 'box.config.json');
  const managed = path.join(homeDir, 'managed-skills');
  mkdirSync(managed, { recursive: true });
  mkdirSync(outDir, { recursive: true });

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
      '--force',
    ],
    homeDir
  );
  run(boxBin, ['build', '--config', configPath], homeDir);
  run(boxBin, ['status', '--config', configPath], homeDir);
  run(cliBin, ['verify', path.join(homeDir, '.knolo/box/skills.v5')], homeDir);
  run(
    boxBin,
    [
      'export',
      '--config',
      configPath,
      '--out',
      outDir,
      '--license',
      'Apache-2.0',
    ],
    homeDir
  );
}

const firstHome = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-webhook-pack-build1-')
);
const secondHome = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-webhook-pack-build2-')
);
const secondOut = path.join(secondHome, 'export');

try {
  buildInto(firstHome, exportDir);

  copyFileSync(
    path.join(firstHome, '.knolo/box/pins.json'),
    path.join(exportDir, 'pins.json')
  );
  copyFileSync(
    path.join(firstHome, '.knolo/box/policy.json'),
    path.join(exportDir, 'policy.json')
  );

  // Normalize export-report.json paths so the committed artifact is portable across machines.
  const reportPath = path.join(exportDir, 'export-report.json');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  for (const img of report.images ?? []) {
    if (img.path) img.path = `verification/${img.scope}.v5`;
  }
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  // Second clean rebuild in a different temp home must produce identical pins.
  buildInto(secondHome, secondOut);
  const firstBytes = readFileSync(path.join(exportDir, 'skills.v5'));
  const secondBytes = readFileSync(path.join(secondOut, 'skills.v5'));
  const firstSha = createHash('sha256').update(firstBytes).digest('hex');
  const secondSha = createHash('sha256').update(secondBytes).digest('hex');
  const firstPins = JSON.parse(
    readFileSync(path.join(exportDir, 'pins.json'), 'utf8')
  );
  const secondPins = JSON.parse(
    readFileSync(path.join(secondHome, '.knolo/box/pins.json'), 'utf8')
  );

  assert.equal(firstSha, secondSha, 'deterministic rebuild sha256 mismatch');
  assert.equal(
    firstPins.scopes.skills.stateRoot,
    secondPins.scopes.skills.stateRoot,
    'deterministic rebuild stateRoot mismatch'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        deterministicRebuild: true,
        sha256: firstSha,
        stateRoot: firstPins.scopes.skills.stateRoot,
        bytes: firstBytes.length,
        exported: path.join(exportDir, 'skills.v5'),
      },
      null,
      2
    )
  );
} finally {
  rmSync(firstHome, { recursive: true, force: true });
  rmSync(secondHome, { recursive: true, force: true });
}

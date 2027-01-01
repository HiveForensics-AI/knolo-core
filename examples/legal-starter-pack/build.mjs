// Deterministically rebuild the Legal Starter Pack and export the pinned V5 image.
// Usage: node examples/legal-starter-pack/build.mjs
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DETERMINISTIC_BUILT_AT = '2027-01-01T00:00:00.000Z';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const publisher = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-pack-publisher-legal-starter-')
);
process.on('exit', () => rmSync(publisher, { recursive: true, force: true }));

const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const skills = path.join(here, 'skills');
const exportDir = path.join(here, 'verification');
const existingPinsPath = path.join(exportDir, 'pins.json');
const priorPins = existsSync(existingPinsPath)
  ? JSON.parse(readFileSync(existingPinsPath, 'utf8'))
  : null;

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: publisher, USERPROFILE: publisher },
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result.stdout;
}

mkdirSync(managed, { recursive: true });
mkdirSync(exportDir, { recursive: true });

run(boxBin, [
  'init',
  '--config',
  configPath,
  '--skills',
  skills,
  '--managed-skills',
  managed,
  '--agent',
  'publisher',
]);
run(boxBin, ['build', '--config', configPath]);
run(boxBin, ['status', '--config', configPath]);
run(cliBin, ['verify', path.join(publisher, '.knolo/box/skills.v5')]);
run(boxBin, [
  'export',
  '--config',
  configPath,
  '--out',
  exportDir,
  '--license',
  'Apache-2.0',
]);

// Keep pins.json 100% deterministic across repeated rebuilds of identical sources.
const builtPins = JSON.parse(
  readFileSync(path.join(publisher, '.knolo/box/pins.json'), 'utf8')
);
if (builtPins?.scopes?.skills) {
  const priorSkillPin = priorPins?.scopes?.skills;
  builtPins.scopes.skills.builtAt =
    priorSkillPin &&
    priorSkillPin.sourceDigest === builtPins.scopes.skills.sourceDigest &&
    typeof priorSkillPin.builtAt === 'string'
      ? priorSkillPin.builtAt
      : DEFAULT_DETERMINISTIC_BUILT_AT;
}
writeFileSync(existingPinsPath, `${JSON.stringify(builtPins, null, 2)}\n`);

copyFileSync(
  path.join(publisher, '.knolo/box/policy.json'),
  path.join(exportDir, 'policy.json')
);

// Normalize export-report.json to keep relative paths deterministic across machines.
const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const img of report.images ?? []) {
  if (img.path) img.path = `verification/${img.scope}.v5`;
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

console.log(`\nExported: ${path.join(exportDir, 'skills.v5')}`);

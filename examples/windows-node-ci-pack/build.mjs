// Rebuild the Windows Node CI pack and export the shareable image.
// Usage: node examples/windows-node-ci-pack/build.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
// Use a fresh isolated home on every run. Never recursively delete a caller-provided
// publisher path: it may contain real Knolo state.
const publisher = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-pack-publisher-windows-ci-')
);
process.on('exit', () => rmSync(publisher, { recursive: true, force: true }));
const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const skills = path.join(here, 'skills');
const exportDir = path.join(here, 'verification');

function run(bin, args, env = {}) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: publisher, USERPROFILE: publisher, ...env },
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
  '--force',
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

console.log(`\nPublisher home: ${publisher}`);
console.log(`Config: ${configPath}`);
console.log(`Exported: ${path.join(exportDir, 'skills.v5')}`);

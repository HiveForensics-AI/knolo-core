// Rebuild the Knolo operator pack and export the shareable image.
// Usage: node examples/knolo-operator-pack/build.mjs
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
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
const publisher =
  process.env.KNOLO_PACK_PUBLISHER ||
  path.join(os.tmpdir(), 'knolo-pack-publisher-operator');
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

rmSync(path.join(publisher, '.knolo'), { recursive: true, force: true });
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

// The export report records absolute paths of this machine. Keep it portable.
const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const image of report.images ?? []) {
  image.path = `verification/${path.basename(image.path)}`;
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

// pins.json and policy.json travel with the image so a reader can mount it.
for (const file of ['pins.json', 'policy.json']) {
  copyFileSync(
    path.join(publisher, '.knolo/box', file),
    path.join(exportDir, file)
  );
}

console.log(`\nPublisher home: ${publisher}`);
console.log(`Config: ${configPath}`);
console.log(`Exported: ${path.join(exportDir, 'skills.v5')}`);

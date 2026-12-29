// Rebuild the PowerShell versions pack and export the shareable image.
// Usage: node examples/powershell-versions-pack/build.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const publisher =
  process.env.KNOLO_PACK_PUBLISHER ||
  path.join(os.tmpdir(), 'knolo-pack-publisher-powershell-versions');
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

// The export report records the image at its absolute destination. Store
// the pack-relative path instead so the report is identical on every
// machine, and record the pin generate.mjs and README rely on.
const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const image of report.images) {
  if (path.isAbsolute(image.path)) {
    image.path = path.relative(here, image.path).split(path.sep).join('/');
  }
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

// Record the pin generate.mjs and README rely on.
const [image] = report.images;
if (!report.ok || !image) {
  throw new Error('export did not accept the skills image');
}
writeFileSync(
  path.join(exportDir, 'pins.json'),
  `${JSON.stringify(
    {
      sha256: image.sha256,
      stateRoot: image.stateRoot,
      scope: image.scope,
      license: report.license,
    },
    null,
    2
  )}\n`
);

console.log(`\nPublisher home: ${publisher}`);
console.log(`Config: ${configPath}`);
console.log(`Exported: ${path.join(exportDir, 'skills.v5')}`);

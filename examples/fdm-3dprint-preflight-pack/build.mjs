// Rebuild the FDM 3D-Printing Preflight Knowledge Pack and export the shareable V5 image.
// Usage: node examples/fdm-3dprint-preflight-pack/build.mjs
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const publisher =
  process.env.KNOLO_PACK_PUBLISHER ||
  path.join(os.tmpdir(), 'knolo-pack-publisher-fdm-preflight');
const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const skills = path.join(here, 'skills');
const exportDir = process.env.KNOLO_PACK_OUT || path.join(here, 'verification');

function normalizeLf(dir) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) normalizeLf(full);
    else if (entry.endsWith('.md')) {
      const raw = readFileSync(full, 'utf8');
      const lf = raw.replace(/\r\n/g, '\n');
      if (lf !== raw) writeFileSync(full, lf, 'utf8');
    }
  }
}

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

normalizeLf(skills);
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
copyFileSync(path.join(publisher, '.knolo/box/pins.json'), path.join(exportDir, 'pins.json'));
copyFileSync(path.join(publisher, '.knolo/box/policy.json'), path.join(exportDir, 'policy.json'));

// Keep committed export-report.json free of machine-specific absolute paths
const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
if (Array.isArray(report.images)) {
  for (const img of report.images) {
    if (typeof img.path === 'string') img.path = path.posix.join('verification', path.basename(img.path));
  }
}
writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(`\nPublisher home: ${publisher}`);
console.log(`Config: ${configPath}`);
console.log(`Exported: ${path.join(exportDir, 'skills.v5')}`);

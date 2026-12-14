// Rebuild the WCAG 2.2 AA accessibility pack and export the shareable image.
// Usage: node examples/wcag-22-aa-pack/build.mjs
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
const publisher = path.resolve(
  process.env.KNOLO_PACK_PUBLISHER ||
    path.join(os.tmpdir(), 'knolo-pack-publisher-wcag-22-aa')
);
const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const skills = path.join(here, 'skills');
const exportDir = path.resolve(
  process.env.KNOLO_PACK_OUT || path.join(here, 'verification')
);

function cleanEnv() {
  const env = { ...process.env };
  for (const name of [
    'GROK_HOME',
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
    'KNOLO_MCP_CONFIG',
  ]) {
    delete env[name];
  }
  env.HOME = publisher;
  env.USERPROFILE = publisher;
  return env;
}

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: cleanEnv(),
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result.stdout;
}

rmSync(path.join(publisher, '.knolo'), {
  recursive: true,
  force: true,
  maxRetries: 5,
  retryDelay: 100,
});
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

copyFileSync(
  path.join(publisher, '.knolo/box/pins.json'),
  path.join(exportDir, 'pins.json')
);
copyFileSync(
  path.join(publisher, '.knolo/box/policy.json'),
  path.join(exportDir, 'policy.json')
);

// Keep export-report.json paths relative and free of host-specific prefixes.
const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const img of report.images ?? []) {
  if (img.path) img.path = `verification/${img.scope}.v5`;
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

console.log(`\nPublisher home: ${publisher}`);
console.log(`Config: ${configPath}`);
console.log(`Exported: ${path.join(exportDir, 'skills.v5')}`);

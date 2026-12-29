// Build a shareable image using separately installed, pinned Knolo tools.
import { spawnSync } from 'node:child_process';
import { copyFileSync, constants, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tools = process.env.KNOLO_TOOLS;
if (!tools || !path.isAbsolute(tools)) {
  throw new Error('Set KNOLO_TOOLS to an absolute isolated tool directory.');
}
const modules = path.join(tools, 'node_modules', '@knolo');
const box = path.join(modules, 'box', 'bin', 'knolo-box.mjs');
const cli = path.join(modules, 'cli', 'bin', 'knolo.mjs');
const home = mkdtempSync(path.join(os.tmpdir(), 'knolo-sales-pack-'));
const config = path.join(home, 'box.config.json');
const managed = path.join(home, 'managed');
const exported = path.join(home, 'export');
mkdirSync(managed);

function run(bin, args) {
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !key.toUpperCase().startsWith('KNOLO_BOX_')));
  const result = spawnSync(process.execPath, [bin, ...args], {
    encoding: 'utf8',
    env: { ...env, HOME: home, USERPROFILE: home },
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || String(result.error));
  }
  return result.stdout;
}

run(box, ['init', '--config', config, '--skills', path.join(here, 'skills'),
  '--managed-skills', managed, '--agent', 'publisher']);
run(box, ['build', '--config', config]);
const built = path.join(home, '.knolo', 'box');
run(cli, ['verify', path.join(built, 'skills.v5')]);
run(box, ['export', '--config', config, '--out', exported, '--license', 'Apache-2.0']);
const output = path.join(here, 'verification');
mkdirSync(output);
for (const file of ['skills.v5', 'policy.json', 'pins.json']) {
  const source = file === 'pins.json' || file === 'policy.json'
    ? path.join(built, file) : path.join(exported, file);
  copyFileSync(source, path.join(output, file), constants.COPYFILE_EXCL);
}
const report = JSON.parse(readFileSync(path.join(exported, 'export-report.json'), 'utf8'));
for (const image of report.images ?? []) {
  if (image.path) image.path = 'verification/' + image.scope + '.v5';
}
writeFileSync(path.join(output, 'export-report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log('Image built and exported to', output);
console.log('Temporary build directory:', home);

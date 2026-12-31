// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const here = import.meta.dirname;
const home = resolve(process.argv[2]);
const env = { ...process.env, HOME: home, USERPROFILE: home };
const bin = (name) =>
  resolve(
    here,
    '../../packages',
    name,
    'bin',
    name === 'cli' ? 'knolo.mjs' : 'knolo-' + name + '.mjs'
  );
const run = (tool, ...args) =>
  execFileSync(process.execPath, [tool, ...args], {
    env,
    cwd: home,
    encoding: 'utf8',
    timeout: 30000,
    stdio: 'pipe',
  });
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const box = (cmd, ...args) =>
  run(bin('box'), cmd, '--config', join(home, 'box.json'), ...args);
const output = join(home, 'out');
mkdirSync(join(home, 'managed'));
box(
  'init',
  '--skills',
  join(here, 'skills'),
  '--managed-skills',
  join(home, 'managed'),
  '--agent',
  'demo'
);
box('build');
box('export', '--out', output, '--license', 'Apache-2.0');
const config = join(home, '.knolo/box', 'knolo-mcp-shared.json');
const image = join(output, 'skills.v5');
const settings = read(config);
const mount = settings.mounts[0];
mount.path = image;
writeFileSync(config, JSON.stringify(settings));
const { sha256, stateRoot } = mount;
console.log(JSON.stringify({ sha256, stateRoot }));
mount.sha256 = '0'.repeat(64);
writeFileSync(join(home, 'bad.json'), JSON.stringify(settings));

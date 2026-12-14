import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = fileURLToPath(new URL('./', import.meta.url));
const box = join(here, '../../packages/box/bin/knolo-box.mjs');
const cli = join(here, '../../packages/cli/bin/knolo.mjs');

export function run(home, bin, ...args) {
  return execFileSync(process.execPath, [bin === 'box' ? box : cli, ...args], {
    cwd: home,
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: 'utf8',
    timeout: 30_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

// The subtitle file is never a build input.
export function build(home) {
  const managed = join(home, 'empty');
  const config = join(home, 'box.config.json');
  mkdirSync(managed);
  run(
    home,
    'box',
    'init',
    '--config',
    config,
    '--skills',
    join(here, 'skills'),
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  run(home, 'box', 'build', '--config', config);
  const pack = join(home, 'pack');
  run(
    home,
    'box',
    'export',
    '--config',
    config,
    '--out',
    pack,
    '--license',
    'Apache-2.0'
  );
  const { sha256, stateRoot } = JSON.parse(
    readFileSync(join(home, '.knolo/box/pins.json'), 'utf8')
  ).scopes.skills;
  return { sha256, stateRoot };
}

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const output = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(here, 'verification');
const publisher = await mkdtemp(path.join(tmpdir(), 'knolo-lot-publisher-'));
const config = path.join(publisher, 'box.json');
const managed = path.join(publisher, 'managed');

function box(...args) {
  return execFileSync(
    process.execPath,
    [path.join(root, 'packages/box/bin/knolo-box.mjs'), ...args],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        HOME: publisher,
        USERPROFILE: publisher,
        GROK_HOME: path.join(publisher, '.grok'),
      },
    }
  );
}

try {
  await mkdir(managed);
  await mkdir(output, { recursive: true });
  box(
    'init',
    '--config',
    config,
    '--skills',
    path.join(here, 'skills'),
    '--managed-skills',
    managed,
    '--agent',
    'lot-publisher'
  );
  box('build', '--config', config);
  box('export', '--config', config, '--out', output, '--license', 'Apache-2.0');
  await copyFile(
    path.join(publisher, '.knolo/box/policy.json'),
    path.join(output, 'policy.json')
  );
  const reportPath = path.join(output, 'export-report.json');
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  assert.equal(report.ok, true);
  // Export paths are local; remove machine-specific absolute paths from the published report.
  for (const image of report.images ?? []) {
    if (image.path) image.path = path.basename(image.path);
  }
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
} finally {
  await rm(publisher, { recursive: true, force: true });
}

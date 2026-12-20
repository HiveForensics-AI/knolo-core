// Build a public, skills-only Knowledge Image without reading a user's home.
// Run from the repository root after building @knolo/core and @knolo/box.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const box = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const scratch = mkdtempSync(path.join(os.tmpdir(), 'knolo-bounty-ops-'));
const configPath = path.join(scratch, 'box.json');
const output = path.join(scratch, 'output');
const verification = path.join(here, 'verification');

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `${args[0]} failed`);
  }
  return result.stdout;
}

try {
  mkdirSync(verification, { recursive: true });
  writeFileSync(configPath, `${JSON.stringify({
    output,
    grokHome: scratch,
    agents: ['bounty-ops-reader'],
    scopes: {
      skills: { roots: [path.join(here, 'skills')] },
      files: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  }, null, 2)}\n`);
  run(box, ['build', '--config', configPath]);
  run(cli, ['verify', path.join(output, 'skills.v5')]);
  run(box, ['export', '--config', configPath, '--out', verification, '--license', 'Apache-2.0']);
  copyFileSync(path.join(output, 'pins.json'), path.join(verification, 'pins.json'));
  copyFileSync(path.join(output, 'policy.json'), path.join(verification, 'policy.json'));
  const reportPath = path.join(verification, 'export-report.json');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  for (const image of report.images ?? []) {
    if (image.path) image.path = `verification/${image.scope}.v5`;
  }
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ image: path.join(verification, 'skills.v5') }));
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

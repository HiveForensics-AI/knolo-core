// Build a public, skills-only Knowledge Image without reading a user's home.
// Run from the repository root after building @knolo/core and @knolo/box.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const box = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const scratch = mkdtempSync(path.join(os.tmpdir(), 'knolo-bounty-ops-'));
const verification = path.join(here, 'verification');
const mode = process.argv[2] ?? '--write';
if (!['--write', '--check'].includes(mode) || process.argv.length > 3) {
  throw new Error('usage: node build.mjs [--write|--check]');
}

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

function buildOnce(name) {
  const configPath = path.join(scratch, `${name}.json`);
  const output = path.join(scratch, name);
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        output,
        grokHome: scratch,
        agents: ['bounty-ops-reader'],
        scopes: {
          skills: { roots: [path.join(here, 'skills')] },
          files: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      },
      null,
      2
    )}\n`
  );
  run(box, ['build', '--config', configPath]);
  run(cli, ['verify', path.join(output, 'skills.v5')]);
  return { configPath, output };
}

try {
  const first = buildOnce('first');
  if (mode === '--check') {
    const second = buildOnce('second');
    const generated = readFileSync(path.join(first.output, 'skills.v5'));
    assert.deepEqual(
      generated,
      readFileSync(path.join(second.output, 'skills.v5')),
      'two independent builds produced different image bytes'
    );
    assert.deepEqual(
      generated,
      readFileSync(path.join(verification, 'skills.v5')),
      'committed image differs from a fresh build'
    );
    const committedPin = JSON.parse(
      readFileSync(path.join(verification, 'pins.json'), 'utf8')
    ).scopes.skills;
    const newPin = JSON.parse(
      readFileSync(path.join(first.output, 'pins.json'), 'utf8')
    ).scopes.skills;
    const digest = createHash('sha256').update(generated).digest('hex');
    assert.equal(digest, committedPin.sha256);
    assert.equal(newPin.stateRoot, committedPin.stateRoot);
    console.log(
      JSON.stringify({
        ok: true,
        deterministic: true,
        imageSha256: digest,
        stateRoot: committedPin.stateRoot,
      })
    );
  } else {
    mkdirSync(verification, { recursive: true });
    run(box, [
      'export',
      '--config',
      first.configPath,
      '--out',
      verification,
      '--license',
      'Apache-2.0',
    ]);
    copyFileSync(
      path.join(first.output, 'pins.json'),
      path.join(verification, 'pins.json')
    );
    copyFileSync(
      path.join(first.output, 'policy.json'),
      path.join(verification, 'policy.json')
    );
    const reportPath = path.join(verification, 'export-report.json');
    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    for (const image of report.images ?? []) {
      if (image.path) image.path = `verification/${image.scope}.v5`;
    }
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(
      JSON.stringify({ image: path.join(verification, 'skills.v5') })
    );
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

// Smoke the bundled example skills the way examples/skills/README.md presents
// them: check both skills, pack research-and-cite into a temporary directory,
// and confirm the built skill pack summary.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

function runCli(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliBin, ...args], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

test('the bundled example skills check and pack', async (t) => {
  const researchSkill = path.join(repoRoot, 'examples/skills/research-and-cite');
  const shareSkill = path.join(repoRoot, 'examples/skills/share-findings');

  for (const skill of [researchSkill, shareSkill]) {
    const checked = await runCli(['skill', 'check', skill]);
    assert.equal(checked.status, 0, checked.stderr || checked.stdout);
    assert.match(checked.stdout, /skill\s+\S+/);
    assert.match(checked.stdout, /receipt\s+sr_[0-9a-f]+/);
    assert.match(checked.stdout, /hits\s+\d+/);
  }

  const tmp = await mkdtemp(path.join(tmpdir(), 'knolo-example-skills-'));
  t.after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });
  const outPack = path.join(tmp, 'research-and-cite.knolo-skill');
  const packed = await runCli([
    'skill',
    'pack',
    researchSkill,
    '--out',
    outPack,
    '--json',
  ]);
  assert.equal(packed.status, 0, packed.stderr || packed.stdout);
  const summary = JSON.parse(packed.stdout);
  assert.equal(summary.name, 'research-and-cite');
  assert.match(summary.skillSha256, /^[0-9a-f]{64}$/);
  assert.ok(existsSync(path.join(tmp, 'research-and-cite.knolo-skill')));
});

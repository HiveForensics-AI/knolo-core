import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const guidePath = path.join(repoRoot, 'docs/guides/scheduled-rebuild.md');

function versionOf(relativePath) {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), 'utf8'))
    .version;
}

function fences(markdown) {
  return [...markdown.matchAll(/```bash\n([\s\S]*?)```/g)].map(
    (match) => match[1]
  );
}

function kind(body) {
  const first = body.split('\n').find((line) => line.trim().length > 0) ?? '';
  if (first.startsWith('# Network')) return 'network';
  if (first.startsWith('# This fails')) return 'fails';
  const step = body.match(/^# Step: (\S+)/m);
  return step ? step[1] : 'run';
}

function runBash(body, env) {
  return new Promise((resolve) => {
    const child = spawn('bash', ['--noprofile', '--norc', '-c', body], {
      cwd: repoRoot,
      env,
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
    child.on('exit', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

function pins(home) {
  return JSON.parse(
    readFileSync(path.join(home, '.knolo', 'box', 'pins.json'), 'utf8')
  );
}

test('the scheduled rebuild smoke stays offline', async () => {
  for (const relativePath of [
    'packages/core/dist/index.js',
    'packages/box/dist/cli.js',
  ]) {
    await readFile(path.join(repoRoot, relativePath));
  }
  const guide = await readFile(guidePath, 'utf8');
  assert.match(
    guide,
    new RegExp(`@knolo/cli@${versionOf('packages/cli/package.json')}`)
  );
  assert.match(
    guide,
    new RegExp(`@knolo/box@${versionOf('packages/box/package.json')}`)
  );
  assert.match(
    guide,
    new RegExp(`@knolo/mcp@${versionOf('packages/mcp/package.json')}`)
  );
  assert.match(
    guide,
    new RegExp(`@knolo/core@${versionOf('packages/core/package.json')}`)
  );
  assert.match(guide, /`@knolo\/box@0\.1\.3` includes `export`/);
  assert.match(guide, /`knolo outdated` is in\s+`@knolo\/cli@6\.2\.12`/);
  assert.match(guide, /does not call the public registry/);
  assert.match(guide, /lastAutoRebuild\.ok/);
  assert.match(guide, /box:reader/);
  assert.equal(guide.includes('knolo publish'), true);
  const blocks = fences(guide);
  assert.equal(
    blocks.some((body) => kind(body) === 'network' && body.includes('publish')),
    true
  );
  for (const body of blocks) {
    if (kind(body) !== 'network' && /\bpublish\b/.test(body)) {
      throw new Error('publish must be marked network');
    }
  }

  const home = await mkdtemp(path.join(tmpdir(), 'knolo-schedule-'));
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    KNOLO_SCHEDULE_HOME: home,
  };
  env.GROK_HOME = path.join(home, 'grok');
  for (const name of [
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
    'KNOLO_HUB_URL',
    'KNOLO_MCP_CONFIG',
  ]) {
    delete env[name];
  }

  let builtPin;
  try {
    for (const body of blocks) {
      const mode = kind(body);
      if (mode === 'network') continue;
      const result = await runBash(body, env);
      if (mode === 'fails') {
        assert.notEqual(result.code, 0, result.stderr);
        const report = JSON.parse(result.stdout);
        assert.equal(report.ok, false);
        assert.equal(
          existsSync(path.join(home, 'private-export', 'memory.v5')),
          false
        );
        continue;
      }
      assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
      if (mode === 'build') {
        const record = pins(home);
        builtPin = record.scopes.skills.sha256;
        assert.equal(typeof builtPin, 'string');
      }
      if (mode === 'refresh') {
        const record = pins(home);
        assert.notEqual(record.scopes.skills.sha256, builtPin);
        const status = JSON.parse(result.stdout);
        const skills = status.find((scope) => scope.id === 'skills');
        assert.equal(skills.stale, false);
        assert.equal(skills.lastAutoRebuild.ok, true);
        builtPin = record.scopes.skills.sha256;
      }
      if (mode === 'export') {
        const report = JSON.parse(result.stdout);
        assert.equal(report.ok, true);
        assert.equal(report.images[0].sha256, pins(home).scopes.skills.sha256);
        assert.equal(existsSync(path.join(home, 'export', 'memory.v5')), false);
      }
      if (mode === 'idle') {
        assert.equal(pins(home).scopes.skills.sha256, builtPin);
      }
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

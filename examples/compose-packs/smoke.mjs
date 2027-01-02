import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const guidePath = path.join(repoRoot, 'docs/guides/compose-packs.md');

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

function lastJson(stdout) {
  const matches = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = 0; index < stdout.length; index += 1) {
    const char = stdout[index];
    if (inString) {
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      if (depth === 0) start = index;
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        matches.push(stdout.slice(start, index + 1));
        start = -1;
      }
    }
  }
  if (matches.length === 0) throw new Error(stdout);
  return JSON.parse(matches[matches.length - 1]);
}

function fileHash(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

test('the compose packs smoke stays offline', async () => {
  for (const relativePath of [
    'packages/core/dist/index.js',
    'packages/box/dist/cli.js',
  ]) {
    await readFile(path.join(repoRoot, relativePath));
  }
  const guide = await readFile(guidePath, 'utf8');
  const readme = await readFile(
    path.join(repoRoot, 'examples/compose-packs/README.md'),
    'utf8'
  );
  const refundPack = await readFile(
    path.join(repoRoot, 'examples/compose-packs/packs/refund-policy/SKILL.md'),
    'utf8'
  );
  const supportPack = await readFile(
    path.join(
      repoRoot,
      'examples/compose-packs/packs/support-escalation/SKILL.md'
    ),
    'utf8'
  );
  assert.match(readme, /Apache-2\.0-licensed/);
  assert.match(readme, /node --test examples\/compose-packs\/smoke\.mjs/);
  assert.match(refundPack, /license: Apache-2\.0/);
  assert.match(supportPack, /license: Apache-2\.0/);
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
    new RegExp(`@knolo/core@${versionOf('packages/core/package.json')}`)
  );
  assert.match(guide, /in the published `@knolo\/cli@6\.2\.14` tarball/);
  assert.match(guide, /does not call the public registry/);
  assert.match(guide, /composition-members-1/);
  assert.match(guide, /COMPOSITION_DIGEST_MISMATCH/);
  assert.match(guide, /does not open a port/);
  const blocks = fences(guide);
  assert.deepEqual(
    blocks.map((body) => kind(body)),
    ['upstream', 'second', 'derived', 'cite', 'attest', 'fails']
  );
  for (const body of blocks) {
    if (/\bpublish\b/.test(body)) {
      throw new Error('a bash fence must not publish');
    }
  }

  const work = await mkdtemp(path.join(tmpdir(), 'knolo-compose-'));
  const env = {
    ...process.env,
    HOME: work,
    USERPROFILE: work,
    GROK_HOME: path.join(work, 'grok'),
    // The guide writes this path into JSON, where a backslash is an escape.
    KNOLO_COMPOSE_WORK: work.replaceAll('\\', '/'),
  };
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

  let upstreamRoot;
  let secondRoot;
  let derivedRoot;
  let compositionRoot;
  let upstreamHash;
  let secondHash;
  const upstreamFile = path.join(work, 'upstream.v5');
  const secondFile = path.join(work, 'second.v5');
  try {
    for (const body of blocks) {
      const mode = kind(body);
      const result = await runBash(body, env);
      if (mode === 'fails') {
        assert.notEqual(result.code, 0, result.stderr);
        assert.match(result.stdout, /COMPOSITION_DIGEST_MISMATCH/);
        assert.equal(result.stdout.trim().startsWith('{'), false);
        assert.equal(fileHash(upstreamFile), upstreamHash);
        assert.equal(fileHash(secondFile), secondHash);
        continue;
      }
      assert.equal(result.code, 0, `${result.stdout}\n${result.stderr}`);
      if (mode === 'upstream') {
        const inspected = lastJson(result.stdout);
        assert.equal(inspected.format, 'v5-knowledge-image');
        assert.match(inspected.stateRoot, /^sha256-[a-f0-9]{64}$/);
        upstreamRoot = inspected.stateRoot;
        upstreamHash = fileHash(upstreamFile);
      }
      if (mode === 'second') {
        const inspected = lastJson(result.stdout);
        assert.equal(inspected.format, 'v5-knowledge-image');
        assert.match(inspected.stateRoot, /^sha256-[a-f0-9]{64}$/);
        assert.notEqual(inspected.stateRoot, upstreamRoot);
        secondRoot = inspected.stateRoot;
        secondHash = fileHash(secondFile);
      }
      if (mode === 'derived') {
        const inspected = lastJson(result.stdout);
        assert.match(inspected.stateRoot, /^sha256-[a-f0-9]{64}$/);
        assert.notEqual(inspected.stateRoot, upstreamRoot);
        assert.notEqual(inspected.stateRoot, secondRoot);
        derivedRoot = inspected.stateRoot;
        assert.equal(fileHash(upstreamFile), upstreamHash);
        assert.equal(fileHash(secondFile), secondHash);
      }
      if (mode === 'cite') {
        assert.match(result.stdout, /VERIFIED/);
        const record = JSON.parse(
          readFileSync(path.join(work, 'composition/composition.json'), 'utf8')
        );
        assert.equal(record.host.stateRoot, derivedRoot);
        assert.equal(record.members.length, 2);
        const upstreamMember = record.members.find(
          (item) => item.alias === 'upstream'
        );
        const secondMember = record.members.find(
          (item) => item.alias === 'support'
        );
        assert.equal(upstreamMember.stateRoot, upstreamRoot);
        assert.equal(secondMember.stateRoot, secondRoot);
        assert.match(record.compositionRoot, /^sha256-[a-f0-9]{64}$/);
        assert.notEqual(record.compositionRoot, upstreamRoot);
        assert.notEqual(record.compositionRoot, secondRoot);
        assert.notEqual(record.compositionRoot, derivedRoot);
        compositionRoot = record.compositionRoot;
        assert.equal(fileHash(upstreamFile), upstreamHash);
        assert.equal(fileHash(secondFile), secondHash);
      }
      if (mode === 'attest') {
        assert.match(result.stdout, /VERIFIED/);
        const attestation = JSON.parse(
          readFileSync(path.join(work, 'composition/attestation.json'), 'utf8')
        );
        assert.equal(attestation.statement, 'cited');
        assert.equal(attestation.compositionRoot, compositionRoot);
        assert.equal(attestation.signature, undefined);
        assert.equal(fileHash(upstreamFile), upstreamHash);
        assert.equal(fileHash(secondFile), secondHash);
      }
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

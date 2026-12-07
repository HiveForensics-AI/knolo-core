import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const [{ Client }, { InMemoryTransport }, mcp] = await Promise.all([
  import('@modelcontextprotocol/client'),
  import('@modelcontextprotocol/server'),
  import('../dist/index.js'),
]);
const { openKnoloMcp } = mcp;

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function imageFor(text) {
  return createKnowledgeImageV5({
    actor: 'knolo-box',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

test('the running server loads a mount added by knolo mount add', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mount-add-'));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir, { mode: 0o700 });
  const first = imageFor(
    'Annual enterprise refunds are available within 30 days.'
  );
  const second = imageFor('Pack guide refunds are copied byte for byte.');
  const firstPath = path.join(root, 'local.v5');
  const secondPath = path.join(root, 'shared.v5');
  const policyPath = path.join(root, 'policy.json');
  const configPath = path.join(root, 'knolo-mcp.json');
  await writeFile(firstPath, first.bytes);
  await writeFile(secondPath, second.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy)}\n`);
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'receiver',
        auditDir,
        mounts: [
          {
            id: 'local',
            path: firstPath,
            sha256: sha256(first.bytes),
            stateRoot: first.stateRoot,
            policyPath,
            agents: ['receiver'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  const opened = await openKnoloMcp(configPath);
  const client = new Client({ name: 'knolo-mount-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    opened.server.connect(serverTransport),
  ]);
  try {
    const before = await client.callTool({
      name: 'knolo_status',
      arguments: {},
    });
    assert.deepEqual(
      before.structuredContent.mounts.map((mount) => mount.imageId),
      ['local']
    );
    const cli = spawn(
      process.execPath,
      [
        path.join(repoRoot, 'packages/cli/bin/knolo.mjs'),
        'mount',
        'add',
        `sha256:${sha256(second.bytes)}`,
        '--path',
        secondPath,
        '--policy',
        policyPath,
        '--config',
        configPath,
        '--id',
        'shared',
        '--agent',
        'receiver',
      ],
      { cwd: repoRoot, env: { ...process.env, HOME: root } }
    );
    let stderr = '';
    cli.stderr.setEncoding('utf8');
    cli.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const code = await new Promise((resolve) => {
      cli.on('exit', resolve);
    });
    assert.equal(code, 0, stderr);
    const when = new Date(Date.now() + 5000);
    await utimes(configPath, when, when);
    const after = await client.callTool({
      name: 'knolo_status',
      arguments: {},
    });
    assert.notEqual(after.isError, true, JSON.stringify(after));
    assert.deepEqual(
      after.structuredContent.mounts.map((mount) => mount.imageId).sort(),
      ['local', 'shared']
    );
    const verified = await client.callTool({
      name: 'knolo_verify',
      arguments: {},
    });
    assert.notEqual(verified.isError, true, JSON.stringify(verified));
    assert.equal(verified.structuredContent.results.length, 2);
    assert.equal(
      verified.structuredContent.results.every(
        (result) => result.valid === true
      ),
      true
    );
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

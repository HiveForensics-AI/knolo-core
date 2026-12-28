import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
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
import { promisify } from 'node:util';
import { createKnowledgeImageV5 } from '@knolo/core';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const execFileAsync = promisify(execFile);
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

test('named mount collisions preserve the config and explicit IDs let MCP serve both packs', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mount-add-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  const first = imageFor(
    'Annual enterprise refunds are available within 30 days.'
  );
  const second = imageFor('Pack guide refunds are copied byte for byte.');
  const firstPath = path.join(root, 'local.v5');
  const secondPath = path.join(root, 'shared.v5');
  const policyPath = path.join(root, 'policy.json');
  const configPath = path.join(root, 'knolo-mcp.json');
  const firstDigest = sha256(first.bytes);
  const secondDigest = sha256(second.bytes);
  await mkdir(auditDir, { mode: 0o700 });
  await writeFile(firstPath, first.bytes);
  await writeFile(secondPath, second.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy)}\n`);
  await writeFile(
    path.join(root, 'knolo.lock.json'),
    JSON.stringify({
      packs: {
        'northwind/handbook': {
          version: '1.0.0',
          sha256: firstDigest,
          stateRoot: first.stateRoot,
        },
        'contoso/handbook': {
          version: '1.0.0',
          sha256: secondDigest,
          stateRoot: second.stateRoot,
        },
      },
    })
  );
  const add = (publisher, imagePath, args = []) =>
    execFileAsync(
      process.execPath,
      [
        path.join(repoRoot, 'packages/cli/bin/knolo.mjs'),
        'mount',
        'add',
        `${publisher}/handbook@1.0.0`,
        '--path',
        imagePath,
        '--policy',
        policyPath,
        '--config',
        configPath,
        '--agent',
        'receiver',
        '--audit-dir',
        auditDir,
        ...args,
      ],
      { cwd: root, timeout: 30_000 }
    );

  await add('northwind', firstPath);
  const originalConfig = await readFile(configPath);
  await assert.rejects(add('contoso', secondPath), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /Mount handbook already serves sha256:/);
    assert.match(error.stderr, /--id <new-id>/);
    return true;
  });
  assert.deepEqual(await readFile(configPath), originalConfig);

  await add('northwind', firstPath);
  assert.deepEqual(await readFile(configPath), originalConfig);

  const opened = await openKnoloMcp(configPath);
  const client = new Client({ name: 'knolo-mount-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([
      client.connect(clientTransport),
      opened.server.connect(serverTransport),
    ]);
    const before = await client.callTool({
      name: 'knolo_status',
      arguments: {},
    });
    assert.deepEqual(
      before.structuredContent.mounts.map((mount) => mount.imageId),
      ['handbook']
    );
    await add('contoso', secondPath, ['--id', 'contoso-handbook']);
    const when = new Date(Date.now() + 5000);
    await utimes(configPath, when, when);
    const after = await client.callTool({
      name: 'knolo_status',
      arguments: {},
    });
    assert.notEqual(after.isError, true, JSON.stringify(after));
    assert.deepEqual(
      after.structuredContent.mounts.map((mount) => mount.imageId).sort(),
      ['contoso-handbook', 'handbook']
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

    const searched = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'refunds' },
    });
    assert.notEqual(searched.isError, true, JSON.stringify(searched));
    assert.deepEqual(
      searched.structuredContent.hits.map((hit) => hit.imageId).sort(),
      ['contoso-handbook', 'handbook']
    );

    await add('contoso', secondPath, ['--id', 'handbook']);
    const replaced = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(
      replaced.mounts.map((mount) => [mount.id, mount.sha256]).sort(),
      [
        ['contoso-handbook', secondDigest],
        ['handbook', secondDigest],
      ]
    );
  } finally {
    await client.close();
  }
});

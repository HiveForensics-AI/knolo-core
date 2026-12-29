// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fragment } from './fragment.mjs';

const cli = fileURLToPath(new URL('./fragment.mjs', import.meta.url));

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'NullClaw demo $ '));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const path = join(dir, 'two mounts.json');
  const policyPath = join(dir, 'policy.json');
  await writeFile(
    policyPath,
    JSON.stringify({ version: 1, default: 'deny', rules: [] })
  );
  const mounts = [];
  for (const id of ['west', 'east']) {
    const image = join(dir, id + '.knolo');
    await writeFile(image, id);
    mounts.push({
      id,
      path: image,
      policyPath,
      principal: 'mcp:reader',
      agents: [id === 'east' ? 'demo' : 'other'],
      sha256: createHash('sha256').update(id).digest('hex'),
      stateRoot: 'sha256-' + 'b'.repeat(64),
    });
  }
  const data = { agentId: 'demo', auditDir: join(dir, 'audit'), mounts };
  const save = () => writeFile(path, JSON.stringify(data));
  await save();
  return { path, data, save };
}

test('prints only the NullClaw entry, with literal absolute paths', async (t) => {
  const { path } = await fixture(t);
  const before = await readFile(path, 'utf8');
  const { stdout, stderr, status } = spawnSync(process.execPath, [cli, path], {
    encoding: 'utf8',
  });
  assert.equal(status, 0, stderr);
  const output = JSON.parse(stdout);
  const [launcher] = output.mcp_servers.knolo.args;
  assert.ok(isAbsolute(launcher));
  assert.deepEqual(output, {
    mcp_servers: {
      knolo: {
        transport: 'stdio',
        command: process.execPath,
        args: [launcher, '--config', path],
        timeout_ms: 30000,
      },
    },
  });
  assert.equal(await readFile(path, 'utf8'), before);
});

test('prints no partial config when a second image changes', async (t) => {
  const { path, data } = await fixture(t);
  await writeFile(data.mounts[1].path, 'west');
  const { stdout, stderr, status } = spawnSync(process.execPath, [cli, path], {
    encoding: 'utf8',
  });
  assert.equal(status, 1);
  assert.equal(stdout, '');
  assert.match(stderr, /pinned bytes for east/);
});

for (const [title, change, message] of [
  [
    'duplicate mount',
    (c) => {
      c.mounts[1].id = c.mounts[0].id;
    },
    /duplicate/i,
  ],
  [
    'missing permission',
    (c) => {
      c.agentId = 'provider';
    },
    /allows/,
  ],
  [
    'relative image path',
    (c) => {
      c.mounts[0].path = 'relative';
    },
    /absolute/,
  ],
  [
    'relative audit directory',
    (c) => {
      c.auditDir = 'audit';
    },
    /auditDir/,
  ],
  [
    'missing principal',
    (c) => {
      delete c.mounts[0].principal;
    },
    /principal/,
  ],
  [
    'missing policy path',
    (c) => {
      delete c.mounts[0].policyPath;
    },
    /policyPath/,
  ],
  [
    'malformed root',
    (c) => {
      c.mounts[0].stateRoot = 'abc';
    },
    /stateRoot/,
  ],
  [
    'unknown digest',
    (c) => {
      delete c.mounts[1].sha256;
    },
    /sha256/,
  ],
  [
    'oversize image',
    (c) => {
      c.maxImageBytes = 1;
    },
    /size/,
  ],
]) {
  test('rejects ' + title, async (t) => {
    const { path, data, save } = await fixture(t);
    change(data);
    await save();
    await assert.rejects(fragment(path), message);
  });
}

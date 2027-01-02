// Run the offline example smokes that no other suite runs: examples/windsurf
// on its own, and the mastra, ai-sdk and mcp-stdio-client smokes with
// KNOLO_MCP_CONFIG pointing at a pinned local image. The anythingllm and
// librechat examples already have their own test files, and the Python host
// smokes run in CI jobs. The workspace test order builds @knolo/ai-sdk and
// @knolo/mastra before @knolo/mcp, so their dist directories exist here.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const encoder = new TextEncoder();

function runSmoke(t, relative, env = {}) {
  const script = path.join(repoRoot, relative);
  assert.ok(existsSync(script), `${relative} is missing`);
  const result = spawnSync(process.execPath, [script], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 120000,
  });
  assert.equal(
    result.status,
    0,
    `${relative} exited ${result.status}\n${result.stderr || result.stdout}`
  );
}

async function fixtureConfig() {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo-example-smokes-'));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: { namespace: 'support' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Monthly plans are available within 14 days.'),
        meta: { namespace: 'support' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir, { recursive: true });
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const configPath = path.join(root, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'mcp',
        auditDir,
        mounts: [
          {
            id: 'support',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['mcp'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  return { root, configPath };
}

test('the mastra, ai-sdk and mcp-stdio-client example smokes run', async (t) => {
  for (const pkg of ['ai-sdk', 'mastra', 'mcp']) {
    assert.ok(
      existsSync(path.join(repoRoot, `packages/${pkg}/dist/index.js`)),
      `build @knolo/${pkg} before running this test`
    );
  }
  const { root, configPath } = await fixtureConfig();
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const relative of [
    'examples/ai-sdk/smoke.mjs',
    'examples/mastra/smoke.mjs',
    'examples/mcp-stdio-client/smoke.mjs',
  ]) {
    runSmoke(t, relative, { KNOLO_MCP_CONFIG: configPath });
  }
});

test('the windsurf example smoke runs on its own', (t) => {
  for (const pkg of ['box', 'mcp']) {
    assert.ok(
      existsSync(path.join(repoRoot, `packages/${pkg}/dist/index.js`)),
      `build @knolo/${pkg} before running this test`
    );
  }
  runSmoke(t, 'examples/windsurf/smoke.mjs');
});

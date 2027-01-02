import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dir, '..', '..');
const mcpBin = path.join(repoRoot, 'packages', 'mcp', 'bin', 'knolo-mcp.mjs');

const readme = readFileSync(path.join(dir, 'README.md'), 'utf8');
const adapter = readFileSync(path.join(dir, 'plugin.mjs'), 'utf8');
assert.match(readme, /@knolo\/mcp@0\.2\.6/);
assert.match(
  readme,
  /A receipt is an integrity check\. It does not mean a claim is proven\./
);
assert.doesNotMatch(readme, /127\.0\.0\.1|localhost:\d/);
assert.ok(adapter.includes('withKnoloStdio'));

const prevCmd = process.env.KNOLO_MCP_COMMAND;
const prevArgs = process.env.KNOLO_MCP_ARGS;
process.env.KNOLO_MCP_COMMAND = process.execPath;
process.env.KNOLO_MCP_ARGS = JSON.stringify([mcpBin]);

const workDir = mkdtempSync(path.join(tmpdir(), 'knolo-fastify-smoke-'));
try {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'fastify:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'fastify:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    actor: 'fastify-smoke',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'source: runbook/refunds.md\nlocator: line 1\n\nAnnual enterprise refunds require VP Finance approval within 14 days.'
        ),
        meta: { scope: 'docs', path: 'runbook/refunds.md', locator: 'line 1' },
      },
    ],
  });
  const imagePath = path.join(workDir, 'docs.v5');
  const policyPath = path.join(workDir, 'policy.json');
  const auditDir = path.join(workDir, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(imagePath, image.bytes);
  writeFileSync(policyPath, JSON.stringify(policy, null, 2));
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  const config = {
    agentId: 'fastify-example',
    auditDir,
    mounts: [
      {
        id: 'docs',
        path: imagePath,
        sha256,
        stateRoot: image.stateRoot,
        policyPath,
        principal: 'fastify:reader',
        agents: ['fastify-example'],
      },
    ],
  };
  const configPath = path.join(workDir, 'knolo-mcp.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));

  const receiptId = await withKnoloStdio(configPath, async (client) => {
    const tools = await client.listTools();
    for (const expected of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(tools.includes(expected), `missing tool ${expected}`);
    }
    const status = await client.status();
    assert.ok(status.ok === true || Array.isArray(status.mounts));
    const search = await client.search('refunds', { limit: 1 });
    const id = search.receipts?.[0]?.receiptId;
    assert.match(id, /^qr_[a-f0-9]{24}$/);
    assert.ok(JSON.stringify(search.hits).includes('VP Finance'));
    const verified = await client.verify('docs');
    assert.equal(verified.results?.[0]?.valid, true);
    return id;
  });

  const blocker = path.join(workDir, 'not-a-directory');
  writeFileSync(blocker, 'blocked');
  const blockedCfg = path.join(workDir, 'knolo-mcp-blocked.json');
  writeFileSync(
    blockedCfg,
    JSON.stringify({ ...config, auditDir: path.join(blocker, 'audit') })
  );
  await assert.rejects(
    () => withKnoloStdio(blockedCfg, (c) => c.search('refunds', { limit: 1 })),
    (err) =>
      err instanceof KnoloMcpError &&
      err.code === 'AUDIT_UNAVAILABLE' &&
      !err.message.includes('VP Finance')
  );

  const badPinCfg = path.join(workDir, 'knolo-mcp-badpin.json');
  writeFileSync(
    badPinCfg,
    JSON.stringify({
      ...config,
      mounts: [{ ...config.mounts[0], sha256: '0'.repeat(64) }],
    })
  );
  await assert.rejects(
    () => withKnoloStdio(badPinCfg, (c) => c.search('refunds', { limit: 1 })),
    (err) => err instanceof KnoloMcpError && !err.message.includes('VP Finance')
  );

  console.log(`fastify smoke ok: receiptId=${receiptId}`);
} finally {
  if (prevCmd === undefined) delete process.env.KNOLO_MCP_COMMAND;
  else process.env.KNOLO_MCP_COMMAND = prevCmd;
  if (prevArgs === undefined) delete process.env.KNOLO_MCP_ARGS;
  else process.env.KNOLO_MCP_ARGS = prevArgs;
  rmSync(workDir, { recursive: true, force: true });
}

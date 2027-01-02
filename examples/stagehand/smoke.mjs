// Offline smoke test for examples/stagehand.
// Validates knolo-mcp.example.json and buildStagehandKnoloServerSpec fail-closed
// guards, builds a temporary V5 Knowledge Image fixture, drives the local
// workspace @knolo/mcp server over stdio, checks knolo_status / knolo_search /
// knolo_get / knolo_verify, and verifies qr_ audit receipt generation.
// Usage: node examples/stagehand/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import {
  buildStagehandKnoloServerSpec,
  createStagehandAgentOptions,
  KnoloStdioMcpClient,
} from './knolo-stagehand.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

function parseToolPayload(toolResult) {
  assert.notEqual(
    toolResult.isError,
    true,
    `Tool returned error: ${JSON.stringify(toolResult)}`
  );
  if (toolResult.structuredContent) {
    return toolResult.structuredContent;
  }
  const textBlock = (toolResult.content || []).find((c) => c.type === 'text');
  assert.ok(textBlock?.text, 'Expected structuredContent or text JSON block');
  return JSON.parse(textBlock.text);
}

test('Stagehand knolo-mcp.example.json and server spec validate fail-closed', () => {
  const cfg = JSON.parse(
    readFileSync(path.join(here, 'knolo-mcp.example.json'), 'utf8')
  );
  assert.equal(cfg.agentId, 'stagehand');
  assert.ok(Array.isArray(cfg.mounts) && cfg.mounts.length === 1);
  assert.ok(cfg.mounts[0].agents.includes('stagehand'));
  assert.match(cfg.mounts[0].sha256, /^[0-9a-f]{64}$/);
  assert.match(cfg.mounts[0].stateRoot, /^[0-9a-f]{64}$/);

  const spec = buildStagehandKnoloServerSpec({
    configPath: '/absolute/knolo-mcp.json',
  });
  assert.equal(spec.command, 'npx');
  assert.deepEqual(spec.args, [
    '-y',
    '@knolo/mcp@0.2.6',
    '--config',
    '/absolute/knolo-mcp.json',
  ]);

  assert.throws(
    () => buildStagehandKnoloServerSpec({ configPath: 'relative.json' }),
    /absolute/
  );
  assert.throws(
    () => buildStagehandKnoloServerSpec({ configPath: '' }),
    /non-empty/
  );
});

test('Stagehand @knolo/mcp stdio smoke test passes offline against a V5 fixture', async () => {
  assert.ok(
    existsSync(mcpBin),
    `Missing MCP binary at ${mcpBin}. Run npm run build --workspace @knolo/mcp first.`
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-stagehand-'));
  let client;
  try {
    const encoder = new TextEncoder();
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
            'Stagehand browser agents verify checkout policy pins locally before submitting forms.'
          ),
          meta: { namespace: 'runbooks', path: 'runbooks/checkout-policy.md' },
        },
      ],
    });
    const imagePath = path.join(tmpRoot, 'stagehand-demo.v5');
    const policyPath = path.join(tmpRoot, 'policy.json');
    const auditDir = path.join(tmpRoot, 'audit');
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    await mkdir(auditDir, { recursive: true });
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
    const sha256 = createHash('sha256').update(image.bytes).digest('hex');

    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          agentId: 'stagehand',
          auditDir,
          mounts: [
            {
              id: 'stagehand-demo',
              path: imagePath,
              sha256,
              stateRoot: image.stateRoot,
              policyPath,
              agents: ['stagehand'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );

    // Fail-closed check: a missing config path must exit non-zero.
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    const spec = buildStagehandKnoloServerSpec({
      configPath,
      binPath: mcpBin,
    });
    client = new KnoloStdioMcpClient(spec, { cwd: repoRoot });
    const initResp = await client.initialize('stagehand-smoke');
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    const agentOpts = createStagehandAgentOptions({
      client,
      model: 'anthropic/claude-sonnet-4-6',
    });
    assert.deepEqual(agentOpts.integrations, [client]);

    const tools = await client.listTools();
    const toolNames = tools.map((t) => t.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    const statusPayload = parseToolPayload(
      await client.callTool({ name: 'knolo_status', arguments: {} })
    );
    assert.ok(Array.isArray(statusPayload.mounts));
    assert.equal(statusPayload.mounts[0].imageId, 'stagehand-demo');

    const searchPayload = parseToolPayload(
      await client.callTool({
        name: 'knolo_search',
        arguments: {
          imageId: 'stagehand-demo',
          query: 'checkout policy',
          limit: 3,
        },
      })
    );
    assert.ok(searchPayload.hits.length >= 1, 'expected at least 1 search hit');
    assert.ok(
      Array.isArray(searchPayload.receipts) &&
        /^qr_[a-f0-9]{24}$/.test(searchPayload.receipts[0]?.receiptId),
      'search must emit a qr_ receipt'
    );

    const hit = searchPayload.hits[0];
    const getPayload = parseToolPayload(
      await client.callTool({
        name: 'knolo_get',
        arguments: {
          imageId: 'stagehand-demo',
          objectId: hit.objectId,
          stateRoot: hit.stateRoot,
        },
      })
    );
    assert.match(
      getPayload.excerpt ?? getPayload.text ?? getPayload.content ?? '',
      /Stagehand browser agents verify checkout/
    );

    const verifyPayload = parseToolPayload(
      await client.callTool({
        name: 'knolo_verify',
        arguments: { imageId: 'stagehand-demo' },
      })
    );
    assert.equal(verifyPayload.results?.[0]?.imageId, 'stagehand-demo');
    assert.equal(verifyPayload.results?.[0]?.stateRoot, image.stateRoot);
    assert.equal(verifyPayload.results?.[0]?.valid, true);

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.length >= 1,
      'auditDir must contain a qr_ receipt file'
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'stagehand',
          tools: toolNames,
          receiptId: searchPayload.receipts[0].receiptId,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
        },
        null,
        2
      )
    );
  } finally {
    if (client) await client.close();
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

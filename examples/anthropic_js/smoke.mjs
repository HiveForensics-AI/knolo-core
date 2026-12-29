// Validate Knolo MCP tools through Anthropic's official @anthropic-ai/sdk
// mcpTools(tools, mcpClient) helper.
//
// Offline by default: no API key and no Claude model call.
// Pass --live with ANTHROPIC_API_KEY set to invoke Claude via
// anthropic.beta.messages.toolRunner(...).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  SYSTEM_PROMPT,
  buildAnthropicTools,
  createKnoloTransport,
  mcpConfigPath,
} from './server.mjs';

const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

function parseToolResult(raw, label) {
  if (typeof raw === 'string') {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  }
  if (Array.isArray(raw)) {
    for (const block of raw) {
      if (block && typeof block === 'object' && typeof block.text === 'string') {
        const parsed = JSON.parse(block.text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    }
  }
  throw new Error(`${label} returned unexpected output: ${JSON.stringify(raw)}`);
}

async function assertAuditUnavailable(configPath) {
  const workDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-anthropic-js-audit-'));
  try {
    const config = JSON.parse(readFileSync(configPath, 'utf8'));
    const blocker = path.join(workDir, 'not-a-directory');
    writeFileSync(blocker, 'blocked', 'utf8');
    config.auditDir = path.join(blocker, 'audit');
    const blockedConfig = path.join(workDir, 'knolo-mcp-blocked.json');
    writeFileSync(blockedConfig, JSON.stringify(config), 'utf8');

    const transport = createKnoloTransport(blockedConfig);
    const client = new Client({ name: 'knolo-anthropic-js-audit', version: '1.0.0' });
    await client.connect(transport);
    try {
      const listed = await client.listTools();
      const tools = buildAnthropicTools(listed.tools, client);
      const searchTool = tools.find((tool) => tool.name === 'knolo_search');
      assert.ok(searchTool, 'knolo_search tool missing');
      let combined = '';
      try {
        const output = await searchTool.run({ query: 'refunds', limit: 1 });
        combined = JSON.stringify(output);
      } catch (error) {
        combined = error instanceof Error ? error.message : String(error);
      }
      assert.match(combined, /AUDIT_UNAVAILABLE/);
    } finally {
      await client.close();
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function runLive(tools) {
  const apiKey = (process.env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('Set ANTHROPIC_API_KEY when passing --live.');
  }
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5';
  const anthropic = new Anthropic({ apiKey });
  const finalMessage = await anthropic.beta.messages.toolRunner({
    model,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    tools,
    messages: [
      {
        role: 'user',
        content:
          'Use knolo_search to find the enterprise refund policy and report the receipt id.',
      },
    ],
  });
  return (finalMessage.content ?? [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n');
}

async function main() {
  const liveMode = process.argv.slice(2).includes('--live');
  const configPath = mcpConfigPath();
  if (!configPath) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }

  const transport = createKnoloTransport(configPath);
  const client = new Client({ name: 'knolo-anthropic-js-smoke', version: '1.0.0' });
  await client.connect(transport);

  let objectId;
  let excerpt;
  let receiptId;
  let names;
  let anthropicTools;
  let liveReply = null;

  try {
    const listed = await client.listTools();
    const runnableTools = buildAnthropicTools(listed.tools, client);
    names = runnableTools.map((tool) => tool.name).sort();
    assert.deepEqual(names, EXPECTED_TOOLS, `unexpected tools: ${JSON.stringify(names)}`);

    // Verify Anthropic BetaRunnableTool definitions offline.
    anthropicTools = runnableTools
      .map((tool) => {
        assert.equal(typeof tool.name, 'string');
        assert.equal(typeof tool.input_schema, 'object');
        assert.equal(typeof tool.run, 'function');
        return tool.name;
      })
      .sort();
    assert.deepEqual(anthropicTools, EXPECTED_TOOLS);

    const byName = new Map(runnableTools.map((tool) => [tool.name, tool]));

    // Invoke knolo_search, knolo_get, and knolo_verify through Anthropic's mcpTools wrappers.
    const searchRaw = await byName.get('knolo_search').run({
      query: 'enterprise refunds',
      limit: 4,
    });
    const searchData = parseToolResult(searchRaw, 'knolo_search');
    assert.ok(Array.isArray(searchData.hits) && searchData.hits.length === 1);
    const hit = searchData.hits[0];
    excerpt = String(hit.excerpt ?? '');
    assert.match(excerpt, /Annual enterprise refunds/);
    objectId = hit.objectId;
    const { imageId, stateRoot } = hit;
    assert.ok(imageId && stateRoot && objectId);

    assert.ok(Array.isArray(searchData.receipts) && searchData.receipts.length > 0);
    receiptId = searchData.receipts[0].receiptId;
    assert.ok(typeof receiptId === 'string' && receiptId.length > 0);

    const config = JSON.parse(readFileSync(configPath, 'utf8'));
    const receiptPath = path.join(config.auditDir, `${receiptId}.json`);
    const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
    assert.equal(receipt.version, 'openclaw-knolo-query-v1');

    const getRaw = await byName.get('knolo_get').run({
      imageId,
      stateRoot,
      objectId,
    });
    const getData = parseToolResult(getRaw, 'knolo_get');
    assert.match(String(getData.content ?? ''), /Annual enterprise refunds/);

    const verifyRaw = await byName.get('knolo_verify').run({ imageId });
    const verifyData = parseToolResult(verifyRaw, 'knolo_verify');
    assert.ok(Array.isArray(verifyData.results) && verifyData.results.length === 1);
    assert.equal(verifyData.results[0].imageId, imageId);
    assert.equal(verifyData.results[0].stateRoot, stateRoot);
    assert.equal(verifyData.results[0].valid, true);

    if (liveMode) {
      liveReply = await runLive(runnableTools);
    }
  } finally {
    await client.close();
  }

  await assertAuditUnavailable(configPath);

  const summary = {
    tools: names,
    anthropicTools,
    objectId,
    excerpt,
    receiptId,
    verified: true,
    auditFailureChecked: true,
    modelCalled: liveMode,
    ...(liveReply !== null ? { reply: liveReply } : {}),
  };
  process.stdout.write(`${JSON.stringify(summary)}\n`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});

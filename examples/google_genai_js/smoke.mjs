/**
 * Validate Knolo MCP tools through @google/genai mcpToTool over stdio.
 *
 * Offline by default: no API key and no Gemini model call.
 * Pass --live with GEMINI_API_KEY set to invoke Gemini with mcpToTool(client).
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, mcpToTool } from '@google/genai';
import {
  buildGenerateConfig,
  connectKnoloClient,
  mcpConfigPath,
} from './server.mjs';

const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

function blockedConfig(configPath) {
  const dir = path.dirname(configPath);
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const blocker = path.join(dir, 'not-a-directory');
  writeFileSync(blocker, 'blocked', 'utf8');
  config.auditDir = path.join(blocker, 'audit');
  const blocked = path.join(dir, 'knolo-mcp-blocked.json');
  writeFileSync(blocked, JSON.stringify(config), 'utf8');
  return blocked;
}

function toolBody(result, label) {
  if (result?.isError) {
    throw new Error(`${label} returned error: ${JSON.stringify(result)}`);
  }
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const text = result?.content?.[0]?.text;
  if (typeof text === 'string') {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') return parsed;
  }
  throw new Error(`${label} returned no structured JSON body`);
}

async function assertAuditUnavailable(configPath) {
  const client = await connectKnoloClient(blockedConfig(configPath));
  try {
    const result = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'refunds', limit: 1 },
    });
    const combined = JSON.stringify(result);
    assert.ok(
      combined.includes('AUDIT_UNAVAILABLE'),
      `expected AUDIT_UNAVAILABLE, got ${combined}`
    );
  } finally {
    await client.close();
  }
}

async function runLive(client) {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('Set GEMINI_API_KEY when passing --live.');
  }
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents:
      'Use knolo_search to find the enterprise refund policy and report the receipt id.',
    config: buildGenerateConfig(client),
  });
  return response.text ?? '';
}

const liveMode = process.argv.includes('--live');
const configPath = mcpConfigPath();
if (!configPath) {
  console.error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  process.exit(1);
}

const client = await connectKnoloClient(configPath);
let summary;
try {
  const listed = await client.listTools();
  const names = listed.tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, EXPECTED_TOOLS, `unexpected tools: ${names}`);

  // Verify @google/genai's official mcpToTool bridge converts every Knolo MCP
  // tool into valid Gemini FunctionDeclarations offline.
  const callableTool = mcpToTool(client);
  const geminiTool = await callableTool.tool();
  const declNames = (geminiTool.functionDeclarations ?? [])
    .map((decl) => decl.name)
    .filter(Boolean)
    .sort();
  assert.deepEqual(
    declNames,
    EXPECTED_TOOLS,
    `unexpected Gemini FunctionDeclarations: ${declNames}`
  );

  // Execute read-only search, get, and verify over stdio.
  const searchData = toolBody(
    await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'enterprise refunds', limit: 4 },
    }),
    'knolo_search'
  );
  assert.ok(
    Array.isArray(searchData.hits) && searchData.hits.length === 1,
    `unexpected hits: ${JSON.stringify(searchData.hits)}`
  );
  const hit = searchData.hits[0];
  assert.ok(
    String(hit.excerpt ?? '').includes('Annual enterprise refunds'),
    `unexpected excerpt: ${hit.excerpt}`
  );
  assert.ok(
    typeof hit.imageId === 'string' &&
      typeof hit.stateRoot === 'string' &&
      typeof hit.objectId === 'string',
    `missing hit identity fields: ${JSON.stringify(hit)}`
  );
  const receiptId = searchData.receipts?.[0]?.receiptId;
  assert.ok(typeof receiptId === 'string' && receiptId.length > 0, 'missing receiptId');

  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const receiptPath = path.join(config.auditDir, `${receiptId}.json`);
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  assert.equal(receipt.version, 'openclaw-knolo-query-v1');

  const getData = toolBody(
    await client.callTool({
      name: 'knolo_get',
      arguments: {
        imageId: hit.imageId,
        stateRoot: hit.stateRoot,
        objectId: hit.objectId,
      },
    }),
    'knolo_get'
  );
  assert.ok(
    String(getData.content ?? '').includes('Annual enterprise refunds'),
    `unexpected knolo_get content: ${JSON.stringify(getData)}`
  );

  const verifyData = toolBody(
    await client.callTool({
      name: 'knolo_verify',
      arguments: { imageId: hit.imageId },
    }),
    'knolo_verify'
  );
  assert.equal(verifyData.results?.length, 1);
  assert.equal(verifyData.results[0].imageId, hit.imageId);
  assert.equal(verifyData.results[0].stateRoot, hit.stateRoot);
  assert.equal(verifyData.results[0].valid, true);

  const liveReply = liveMode ? await runLive(client) : null;
  summary = {
    tools: names,
    geminiDeclarations: declNames,
    objectId: hit.objectId,
    excerpt: hit.excerpt,
    receiptId,
    verified: true,
    auditFailureChecked: true,
    modelCalled: liveMode,
    ...(liveReply !== null ? { reply: liveReply } : {}),
  };
} finally {
  await client.close();
}

await assertAuditUnavailable(configPath);
console.log(JSON.stringify(summary));

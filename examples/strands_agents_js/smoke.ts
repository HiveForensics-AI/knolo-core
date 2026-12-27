/**
 * List Knolo tools through the Strands Agents SDK, search a pinned image,
 * verify the image pin, and confirm audit fail-closed behavior.
 * No model call.
 */

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { McpTool } from '@strands-agents/sdk';
import { knoloClient, mcpConfigPath } from './server.ts';

const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

const GRAPH_TOOLS = [
  'knolo_cortex_verify',
  'knolo_kar_evaluate',
  'knolo_kar_verify',
];

function toolBody(result: unknown): Record<string, unknown> {
  if (result === null || typeof result !== 'object') {
    throw new Error(`tool returned ${typeof result}`);
  }
  const record = result as Record<string, unknown>;
  if (record.isError) throw new Error(JSON.stringify(result));
  let body = record.structuredContent;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    const content = record.content;
    const first =
      Array.isArray(content) && content.length > 0 ? content[0] : undefined;
    const text =
      first !== null && typeof first === 'object'
        ? (first as { text?: unknown }).text
        : undefined;
    if (typeof text === 'string') {
      const parsed: unknown = JSON.parse(text);
      if (
        parsed !== null &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed)
      ) {
        body = parsed;
      }
    }
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('tool result has no structured body');
  }
  return body as Record<string, unknown>;
}

function errorText(result: unknown): string {
  if (result === null || typeof result !== 'object') return String(result);
  const record = result as Record<string, unknown>;
  const content = record.content;
  const first =
    Array.isArray(content) && content.length > 0 ? content[0] : undefined;
  const text =
    first !== null && typeof first === 'object'
      ? (first as { text?: unknown }).text
      : undefined;
  return typeof text === 'string' ? text : JSON.stringify(result);
}

function requireTool(tools: McpTool[], name: string): McpTool {
  const tool = tools.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`missing tool ${name}`);
  return tool;
}

async function blockedConfig(configPath: string): Promise<string> {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    auditDir?: unknown;
  };
  const blocker = path.join(path.dirname(configPath), 'not-a-directory');
  await writeFile(blocker, 'blocked');
  config.auditDir = path.join(blocker, 'audit');
  const blocked = path.join(path.dirname(configPath), 'knolo-mcp-blocked.json');
  await writeFile(blocked, JSON.stringify(config));
  return blocked;
}

async function assertAuditUnavailable(configPath: string): Promise<void> {
  const blocked = knoloClient(await blockedConfig(configPath));
  try {
    const tools = await blocked.listTools();
    const search = requireTool(tools, 'knolo_search');
    const result = await blocked.callTool(search, {
      query: 'refunds',
      limit: 1,
    });
    const record =
      result !== null && typeof result === 'object'
        ? (result as Record<string, unknown>)
        : {};
    const text = errorText(result);
    if (!record.isError || !text.startsWith('AUDIT_UNAVAILABLE:')) {
      throw new Error(`expected AUDIT_UNAVAILABLE error, got: ${text}`);
    }
  } finally {
    await blocked.disconnect();
  }
}

const configPath = mcpConfigPath();
if (configPath === undefined) {
  throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
}

const client = knoloClient(configPath);
try {
  const tools = await client.listTools();
  const names = tools.map((tool) => tool.name).sort();
  if (names.join('\n') !== EXPECTED_TOOLS.join('\n')) {
    throw new Error(`tools ${JSON.stringify(names)}`);
  }
  for (const graphTool of GRAPH_TOOLS) {
    if (names.includes(graphTool)) {
      throw new Error(`unexpected graph tool ${graphTool}`);
    }
  }

  const search = requireTool(tools, 'knolo_search');
  const searchBody = toolBody(
    await client.callTool(search, {
      query: 'enterprise refunds',
      limit: 4,
    })
  );
  const hits = searchBody.hits;
  const receipts = searchBody.receipts;
  if (!Array.isArray(hits) || hits.length !== 1) {
    throw new Error(`hits ${JSON.stringify(hits)}`);
  }
  const hit = hits[0] as Record<string, unknown>;
  const excerpt = String(hit.excerpt ?? '');
  if (!excerpt.includes('Annual enterprise refunds')) {
    throw new Error(`excerpt ${excerpt}`);
  }
  const imageId = hit.imageId;
  const objectId = hit.objectId;
  const stateRoot = hit.stateRoot;
  if (typeof imageId !== 'string' || !imageId) {
    throw new Error(`imageId ${JSON.stringify(imageId)}`);
  }
  if (typeof objectId !== 'string' || !objectId) {
    throw new Error(`objectId ${JSON.stringify(objectId)}`);
  }
  if (typeof stateRoot !== 'string' || !stateRoot.startsWith('sha256-')) {
    throw new Error(`stateRoot ${JSON.stringify(stateRoot)}`);
  }
  if (!Array.isArray(receipts) || receipts.length === 0) {
    throw new Error('missing receipt');
  }
  const receiptRow = receipts[0] as Record<string, unknown>;
  const receiptId = receiptRow.receiptId;
  if (typeof receiptId !== 'string' || !receiptId.startsWith('qr_')) {
    throw new Error(`receiptId ${JSON.stringify(receiptId)}`);
  }
  assert.equal(receiptRow.stateRoot, stateRoot);

  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    auditDir: string;
  };
  const receipt = JSON.parse(
    await readFile(path.join(config.auditDir, `${receiptId}.json`), 'utf8')
  ) as { version?: unknown };
  assert.equal(receipt.version, 'openclaw-knolo-query-v1');

  const verify = requireTool(tools, 'knolo_verify');
  const verified = toolBody(await client.callTool(verify, { imageId }));
  assert.ok(Array.isArray(verified.results) && verified.results.length === 1);
  const image = verified.results[0] as Record<string, unknown>;
  assert.equal(image.valid, true);
  assert.equal(image.stateRoot, stateRoot);

  await assertAuditUnavailable(configPath);
  process.stdout.write(
    `${JSON.stringify({
      tools: names,
      excerpt,
      receiptId,
      imageVerified: image.valid,
      modelCalled: false,
    })}\n`
  );
} finally {
  await client.disconnect();
}

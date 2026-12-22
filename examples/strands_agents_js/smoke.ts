import assert from 'node:assert/strict';
import { knoloClient } from './server.ts';

type ToolResult = {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ text?: string }>;
};

function body<T>(value: unknown): T {
  const result = value as ToolResult;
  assert.equal(result.isError ?? false, false);
  if (result.structuredContent) return result.structuredContent as T;
  const text = result.content?.[0]?.text;
  assert.ok(text, 'missing text content');
  return JSON.parse(text) as T;
}

const client = await knoloClient();
try {
  await client.connect();
  const tools = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify',
  ]);
  const search = tools.find(tool => tool.name === 'knolo_search');
  const verify = tools.find(tool => tool.name === 'knolo_verify');
  assert.ok(search && verify);
  const result = body<{
    hits: Array<{imageId: string; excerpt: string; stateRoot: string}>;
    receipts: Array<{receiptId: string}>;
  }>(await client.callTool(search, {query: 'enterprise refunds', limit: 4}));
  assert.equal(result.hits.length, 1);
  assert.match(result.hits[0].excerpt, /Annual enterprise refunds/);
  assert.match(result.receipts[0].receiptId, /^qr_/);
  const checked = body<{results: Array<{valid: boolean; stateRoot: string}>}>(
    await client.callTool(verify, {imageId: result.hits[0].imageId})
  );
  assert.equal(checked.results[0].valid, true);
  assert.equal(checked.results[0].stateRoot, result.hits[0].stateRoot);
  console.log(JSON.stringify({tools: tools.map(t => t.name).sort(), receiptId: result.receipts[0].receiptId, imageVerified: true, modelCalled: false}));
} finally {
  await client.disconnect();
}

/**
 * Search a pinned image and check a handed-off quote in a second VoltAgent MCP
 * session. No model call.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { knoloMcpConfig, mcpConfigPath } from './server.ts';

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

type VoltTool = {
  name: string;
  execute?: (args: Record<string, unknown>) => Promise<unknown>;
};

type Passage = {
  imageId: string;
  stateRoot: string;
  objectId: string;
  start: number;
  end: number;
};

function stripServerPrefix(name: string): string {
  return name.startsWith('knolo_knolo_') ? name.slice('knolo_'.length) : name;
}

function findTool(tools: VoltTool[], shortName: string): VoltTool {
  const found = tools.find(
    (tool) => stripServerPrefix(tool.name) === shortName
  );
  if (!found || typeof found.execute !== 'function') {
    throw new Error(
      `missing executable tool ${shortName} in ${JSON.stringify(tools.map((t) => t.name))}`
    );
  }
  return found;
}

function toolBody(result: unknown): Record<string, unknown> {
  if (typeof result === 'string') {
    const parsed: unknown = JSON.parse(result);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
  }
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
    if (
      'hits' in record ||
      'results' in record ||
      'content' in record ||
      'images' in record
    ) {
      return record;
    }
    throw new Error(
      `tool result has no structured body: ${JSON.stringify(result)}`
    );
  }
  return body as Record<string, unknown>;
}

async function checkQuotes(
  configPath: string,
  passage: Passage,
  quote: string
) {
  const receiver = knoloMcpConfig(configPath);
  try {
    const tools = (await receiver.getTools()) as VoltTool[];
    const verifyTool = findTool(tools, 'knolo_verify');
    const getTool = findTool(tools, 'knolo_get');

    const verified = toolBody(
      await verifyTool.execute!({ imageId: passage.imageId })
    );
    assert.ok(Array.isArray(verified.results) && verified.results.length === 1);
    const image = verified.results[0] as {
      valid?: unknown;
      stateRoot?: unknown;
    };
    assert.equal(image.valid, true);
    assert.equal(image.stateRoot, passage.stateRoot);

    const source = toolBody(await getTool.execute!(passage));
    assert.equal(source.start, passage.start);
    assert.equal(source.end, passage.end);
    const editedQuote = quote.replace('30 days', '14 days');
    const originalMatches = source.content === quote;
    const editedMatches = source.content === editedQuote;
    assert.equal(originalMatches, true, 'expected an exact quote');
    assert.equal(editedMatches, false, 'expected the edited quote to differ');
    return {
      imageVerified: image.valid,
      originalMatches,
      editedQuote,
      editedMatches,
    };
  } finally {
    await receiver.disconnect();
  }
}

const configPath = mcpConfigPath();
if (configPath === undefined) {
  throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
}

const mcp = knoloMcpConfig(configPath);
try {
  const tools = (await mcp.getTools()) as VoltTool[];
  const names = tools.map((tool) => stripServerPrefix(tool.name)).sort();
  if (names.join('\n') !== EXPECTED_TOOLS.join('\n')) {
    throw new Error(`tools ${JSON.stringify(names)}`);
  }
  for (const graphTool of GRAPH_TOOLS) {
    if (names.includes(graphTool)) {
      throw new Error(`unexpected graph tool ${graphTool}`);
    }
  }

  const searchTool = findTool(tools, 'knolo_search');
  const body = toolBody(
    await searchTool.execute!({
      query: 'enterprise refunds',
      limit: 4,
    })
  );
  const hits = body.hits;
  const receipts = body.receipts;
  if (!Array.isArray(hits) || hits.length !== 1) {
    throw new Error(`hits ${JSON.stringify(hits)}`);
  }
  const hit = hits[0] as Passage & { excerpt?: unknown };
  const excerpt = String(hit.excerpt ?? '');
  if (!excerpt.includes('Annual enterprise refunds')) {
    throw new Error(`excerpt ${JSON.stringify(excerpt)}`);
  }
  if (!Array.isArray(receipts) || receipts.length === 0) {
    throw new Error('missing receipt');
  }
  const receiptId = (receipts[0] as { receiptId?: unknown }).receiptId;
  if (typeof receiptId !== 'string' || !receiptId.startsWith('qr_')) {
    throw new Error(`receiptId ${JSON.stringify(receiptId)}`);
  }
  const config = JSON.parse(await readFile(configPath, 'utf8')) as {
    auditDir?: unknown;
  };
  if (typeof config.auditDir !== 'string') throw new Error('missing auditDir');
  const receipt = JSON.parse(
    await readFile(path.join(config.auditDir, `${receiptId}.json`), 'utf8')
  ) as { version?: unknown };
  if (receipt.version !== 'openclaw-knolo-query-v1') {
    throw new Error(`receipt version ${JSON.stringify(receipt.version)}`);
  }
  const { imageId, objectId, stateRoot, start, end } = hit;
  const quoteCheck = await checkQuotes(
    configPath,
    { imageId, objectId, stateRoot, start, end },
    excerpt
  );
  process.stdout.write(
    `${JSON.stringify({
      tools: names,
      excerpt,
      receiptId,
      quoteCheck,
      modelCalled: false,
    })}\n`
  );
} finally {
  await mcp.disconnect();
}

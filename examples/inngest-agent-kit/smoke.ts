/**
 * Search a pinned image and check a handed-off quote in a second Inngest
 * AgentKit MCP session. No model call.
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Agent, Tool } from '@inngest/agent-kit';
import { createKnoloAgent, mcpConfigPath } from './server.ts';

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

type Passage = {
  imageId: string;
  stateRoot: string;
  objectId: string;
  start: number;
  end: number;
};

type AgentInternals = Agent & {
  initMCP(): Promise<void>;
  _mcpClients: Array<{ close(): Promise<void> }>;
};

function stripServerPrefix(name: string): string {
  return name.startsWith('knolo-') ? name.slice('knolo-'.length) : name;
}

function findTool(agent: Agent, shortName: string): Tool.Any {
  for (const tool of agent.tools.values()) {
    if (stripServerPrefix(tool.name) === shortName) {
      return tool;
    }
  }
  throw new Error(
    `missing tool ${shortName} in ${JSON.stringify([...agent.tools.keys()])}`
  );
}

async function callTool(
  tool: Tool.Any,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const result = await tool.handler(args, {} as never);
  if (Array.isArray(result)) {
    const first = result[0] as { text?: unknown } | undefined;
    if (first && typeof first.text === 'string') {
      const parsed: unknown = JSON.parse(first.text);
      if (
        parsed !== null &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed)
      ) {
        return parsed as Record<string, unknown>;
      }
    }
  }
  if (result !== null && typeof result === 'object' && !Array.isArray(result)) {
    return result as Record<string, unknown>;
  }
  throw new Error(`unexpected tool result: ${JSON.stringify(result)}`);
}

async function closeAgentMcp(agent: AgentInternals): Promise<void> {
  const clients = Array.isArray(agent._mcpClients) ? agent._mcpClients : [];
  await Promise.allSettled(clients.map((client) => client.close()));
}

async function checkQuotes(
  configPath: string,
  passage: Passage,
  quote: string
) {
  const receiver = createKnoloAgent(configPath) as AgentInternals;
  try {
    await receiver.initMCP();
    const verifyTool = findTool(receiver, 'knolo_verify');
    const getTool = findTool(receiver, 'knolo_get');

    const verified = await callTool(verifyTool, { imageId: passage.imageId });
    assert.ok(Array.isArray(verified.results) && verified.results.length === 1);
    const image = verified.results[0] as {
      valid?: unknown;
      stateRoot?: unknown;
    };
    assert.equal(image.valid, true);
    assert.equal(image.stateRoot, passage.stateRoot);

    const source = await callTool(getTool, passage);
    assert.equal(source.start, passage.start);
    assert.equal(source.end, passage.end);
    const editedQuote = quote.includes('30 days')
      ? quote.replace('30 days', '14 days')
      : quote.replace(
          'Annual enterprise refunds',
          'Monthly enterprise refunds'
        );
    assert.notEqual(editedQuote, quote, 'expected a real edit');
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
    await closeAgentMcp(receiver);
  }
}

const configPath = mcpConfigPath();
if (configPath === undefined) {
  throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
}

const agent = createKnoloAgent(configPath) as AgentInternals;
try {
  await agent.initMCP();
  const names = [...agent.tools.keys()].map(stripServerPrefix).sort();
  if (names.join('\n') !== EXPECTED_TOOLS.join('\n')) {
    throw new Error(`tools ${JSON.stringify(names)}`);
  }
  for (const graphTool of GRAPH_TOOLS) {
    if (names.includes(graphTool)) {
      throw new Error(`unexpected graph tool ${graphTool}`);
    }
  }

  const searchTool = findTool(agent, 'knolo_search');
  const body = await callTool(searchTool, {
    query: 'enterprise refunds',
    limit: 4,
  });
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
  await closeAgentMcp(agent);
}

/**
 * Minimal Letta Agent SDK session example backed by @knolo/mcp@0.2.4.
 *
 * Passes Knolo as a session-scoped stdio entry in `mcpServers`, asks one
 * question against the pinned Knowledge Image, and prints the cited answer
 * together with any Knolo query receipt IDs observed in the turn.
 */

import { LettaAgentClient } from '@letta-ai/letta-agent-sdk';
import {
  KNOLO_SERVER_NAME,
  LETTA_SDK_VERSION,
  lettaMcpServers,
  mcpConfigPath,
} from './config.mjs';

const DEFAULT_QUESTION =
  'What is the enterprise refund window? Use the Knolo MCP tools to search the pinned image, verify it, and cite the objectId, stateRoot, and receiptId.';

const DEFAULT_SYSTEM_PROMPT =
  'Answer factual questions about mounted knowledge using only the Knolo MCP tools. Cite the objectId, stateRoot, and qr_ receiptId returned by knolo_search.';

function buildClientOptions(env = process.env) {
  const backend = (env.LETTA_BACKEND ?? 'cloud').trim();
  if (backend === 'cloud') {
    const apiKey = (env.LETTA_API_KEY ?? '').trim();
    if (!apiKey) {
      throw new Error(
        'Set LETTA_API_KEY for the cloud backend, or set LETTA_BACKEND=local.'
      );
    }
    return { backend: 'cloud', apiKey };
  }
  if (backend === 'local') {
    return { backend: 'local' };
  }
  if (backend === 'remote') {
    const url = (env.LETTA_SERVER_URL ?? '').trim();
    if (!url) {
      throw new Error('Set LETTA_SERVER_URL when LETTA_BACKEND=remote.');
    }
    return { backend: 'remote', url };
  }
  throw new Error(
    `Unsupported LETTA_BACKEND "${backend}". Expected cloud, local, or remote.`
  );
}

function collectReceiptIds(text, target) {
  if (typeof text !== 'string') return;
  for (const match of text.matchAll(/\bqr_[A-Za-z0-9_-]+\b/g)) {
    target.add(match[0]);
  }
}

async function main() {
  // Fail closed on missing or relative KNOLO_MCP_CONFIG before opening a client.
  const configPath = mcpConfigPath(process.env);
  const mcpServers = lettaMcpServers(configPath, process.env);
  const clientOptions = buildClientOptions(process.env);
  const question = (process.env.KNOLO_QUESTION ?? '').trim() || DEFAULT_QUESTION;

  const client = new LettaAgentClient(clientOptions);
  let session = null;
  try {
    let agentId = (process.env.LETTA_AGENT_ID ?? '').trim();
    if (!agentId) {
      const createOptions = {
        systemPrompt: DEFAULT_SYSTEM_PROMPT,
      };
      const model = (process.env.LETTA_MODEL ?? '').trim();
      if (model) {
        createOptions.model = model;
      }
      agentId = await client.createAgent(createOptions);
    }

    session = client.resumeSession(agentId, {
      mcpServers,
      allowedTools: [`mcp__${KNOLO_SERVER_NAME}__*`],
    });

    await session.send(question);

    const answerParts = [];
    const receiptIds = new Set();
    let finalResult = null;

    for await (const message of session.stream()) {
      if (message.type === 'assistant' && typeof message.content === 'string') {
        answerParts.push(message.content);
        collectReceiptIds(message.content, receiptIds);
      } else if (
        message.type === 'tool_result' &&
        typeof message.content === 'string'
      ) {
        collectReceiptIds(message.content, receiptIds);
      } else if (message.type === 'result') {
        finalResult = message;
      }
    }

    if (finalResult && !finalResult.success) {
      throw new Error(
        `Letta session turn failed: ${finalResult.errorCode ?? finalResult.error ?? 'unknown error'}`
      );
    }

    const answer = answerParts.join('').trim() || finalResult?.result || '';
    if (!answer) {
      throw new Error('Letta session returned an empty answer.');
    }

    process.stdout.write(
      `${JSON.stringify(
        {
          lettaSdkVersion: LETTA_SDK_VERSION,
          agentId,
          answer,
          receiptIds: [...receiptIds],
        },
        null,
        2
      )}\n`
    );
  } finally {
    if (session) {
      session.close();
    }
    await client.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

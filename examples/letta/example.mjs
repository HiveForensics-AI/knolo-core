#!/usr/bin/env node
// Run a real Letta Agent SDK turn with Knolo MCP tools.
// Usage: node examples/letta/example.mjs /absolute/path/to/knolo-mcp.json
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { LettaAgentClient } from "@letta-ai/letta-agent-sdk";

const configPath = process.argv[2];
if (!configPath || !path.isAbsolute(configPath)) {
  throw new Error(
    "Pass the absolute path to your knolo-mcp.json as the first argument.",
  );
}

const config = JSON.parse(await readFile(configPath, "utf8"));
const stateRoots = (config.mounts ?? [])
  .map((mount) => mount.stateRoot)
  .filter((root) => typeof root === "string" && root.length > 0);
assert.ok(stateRoots.length > 0, "Knolo config must contain a pinned mount stateRoot.");

const client = new LettaAgentClient({ backend: "local" });
let answer = "";
let resultSeen = false;

try {
  const agentId = await client.createAgent({
    name: "knolo-letta-example",
    description: "Answers questions using pinned Knolo knowledge and cites receipts.",
    ...(process.env.LETTA_MODEL ? { model: process.env.LETTA_MODEL } : {}),
    baseTools: [],
    memfs: false,
  });

  await using session = client.createSession(agentId, {
    mcpServers: {
      knolo: {
        command: "npx",
        args: [
          "-y",
          "@knolo/mcp@0.2.4",
          "--config",
          configPath,
        ],
      },
    },
    toolset: { base: "none" },
  });

  const question =
    process.argv.slice(3).join(" ") ||
    "Search the mounted knowledge image for the refund policy. Answer briefly using only the Knolo search result. Cite the exact receipt ID (qr_...) and the image state root. If the evidence is insufficient, say so.";

  await session.send(question);
  for await (const message of session.stream()) {
    if (message.type === "assistant" && message.content) {
      answer = message.content;
    } else if (message.type === "result") {
      resultSeen = true;
      if (!message.success) {
        throw new Error(message.error ?? message.errorDetail ?? "Letta turn failed.");
      }
      if (typeof message.result === "string" && message.result.length > 0) {
        answer = message.result;
      }
    } else if (message.type === "error") {
      throw new Error(message.message);
    }
  }

  assert.ok(resultSeen, "Letta session ended without a successful result.");
  assert.ok(answer.trim(), "Letta returned an empty answer.");
  assert.match(answer, /qr_[a-f0-9]{24}/, "Answer must cite a Knolo receipt ID.");
  assert.ok(
    stateRoots.some((root) => answer.includes(root)),
    "Answer must cite the pinned image state root.",
  );

  process.stdout.write(`${answer.trim()}\n`);
} finally {
  await client.close();
}

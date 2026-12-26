# Letta Agent SDK

This example connects a Letta Agent SDK session to Knolo's local stdio MCP
server. It uses the current TypeScript Agent SDK, not the legacy Letta client
SDK.

The example pins:

- `@letta-ai/letta-agent-sdk@0.8.114`
- `@letta-ai/letta-code@0.34.124` (the local runtime required by the SDK)
- Node.js 22.19 or newer

The smoke test uses Letta's local backend, creates a temporary agent and
session, and passes Knolo through the session's `mcpServers` option. It calls
`bootstrapState()` and checks that the SDK discovered the namespaced Knolo
tools. It does not send a prompt or call a model. Since executing a discovered MCP
tool through an agent turn would require a model turn, a separate local stdio
check runs search, verifies the mounted image, and checks the saved receipt.

## Install and run

From the repository root:

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm install --prefix examples/letta --no-package-lock
node examples/letta/smoke.mjs
```

The smoke is local and does not need a Letta Cloud API key. It does need the
Letta Code runtime installed by the pinned example dependency. The test
creates temporary fixture and Letta state directories and removes them when
finished.

## Use Knolo in your own session

```ts
import { LettaAgentClient } from "@letta-ai/letta-agent-sdk";

const client = new LettaAgentClient({ backend: "local" });

try {
  const agentId = await client.createAgent({
    name: "knolo-assistant",
    persona:
      "Use Knolo search results as evidence and cite the receipt and image state root.",
  });

  await using session = client.createSession(agentId, {
    mcpServers: {
      knolo: {
        command: "npx",
        args: [
          "-y",
          "@knolo/mcp@0.2.4",
          "--config",
          "/absolute/path/to/knolo-mcp.json",
        ],
      },
    },
  });

  await session.send(
    "Search the mounted knowledge image for the refund policy and cite the evidence.",
  );

  for await (const message of session.stream()) {
    if (message.type === "assistant") {
      process.stdout.write(message.content);
    }
  }
} finally {
  await client.close();
}
```

The `knolo-mcp.json` file must point to a pinned local Knowledge Image and
must use absolute paths. For a cloud-backed Letta session, set
`LETTA_API_KEY` and use `backend: "cloud"`; the stdio MCP process still
runs on the Node.js host machine.

Letta exposes MCP tools with names such as
`mcp__knolo__knolo_search` and `mcp__knolo__knolo_verify`. The session owns
the MCP connection and closes it when the session is disposed.

Letta memory blocks preserve an agent's own long-term context. Knolo supplies
retrievable, pinned knowledge and a receipt showing which image and query
produced the evidence. The receipt is an integrity record; it does not prove
that a retrieved claim is true.

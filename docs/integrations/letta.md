# Letta Agent SDK

The Letta Agent SDK supports session-scoped MCP servers. Configure Knolo in
the session's `mcpServers` map:

```ts
import { LettaAgentClient } from "@letta-ai/letta-agent-sdk";

const client = new LettaAgentClient({ backend: "local" });
const agentId = await client.createAgent({
  name: "knolo-assistant",
  persona: "Use Knolo evidence and cite the receipt and image state root.",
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
```

The config must point to a pinned local Knowledge Image and use absolute
paths. The MCP process runs on the Node.js host that owns the session. With
the local backend, no Letta Cloud API key is required. Cloud sessions use
`backend: "cloud"` and `LETTA_API_KEY`; the stdio process still runs on the
Node.js host.

The example pins `@letta-ai/letta-agent-sdk@0.8.114` and
`@letta-ai/letta-code@0.34.124`, and requires Node.js 22.19 or newer.
Letta namespaces discovered tools as `mcp__knolo__knolo_search`,
`mcp__knolo__knolo_get`, `mcp__knolo__knolo_status`, and
`mcp__knolo__knolo_verify`.

Run the offline smoke from the repository root:

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm install --prefix examples/letta --no-package-lock
node examples/letta/smoke.mjs
```

The smoke creates a local Letta agent and session, checks the tools reported
by the SDK session bootstrap, then tests the MCP server against a temporary
pinned fixture. Since executing a discovered MCP tool through an agent turn
would require a model turn, the fixture search, receipt check, image
verification, and missing-config check use a separate direct stdio client.
The smoke does not send a prompt or invoke a model.

Letta memory blocks preserve an agent's own long-term context. Knolo supplies
retrievable, pinned knowledge and a receipt showing which image and query
produced the evidence. The receipt is an integrity record; it does not prove
that a retrieved claim is true.

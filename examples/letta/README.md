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

## Run the end-to-end example

The example below creates a local Letta agent, starts a session with Knolo MCP
tools, asks a question, and prints the final answer. It checks that the answer
includes the Knolo receipt ID and the pinned image state root.

First, configure a Letta model provider in your local Letta Code installation.
Then run:

```bash
node examples/letta/example.mjs /absolute/path/to/knolo-mcp.json
```

You can optionally pass a model handle through `LETTA_MODEL` and provide a
custom question after the config path:

```bash
LETTA_MODEL="your-model-handle" node examples/letta/example.mjs \
  /absolute/path/to/knolo-mcp.json \
  "Find the refund policy and cite the receipt and image state root."
```

The example requires a working local Letta model provider for the live answer.
The separate `smoke.mjs` test is model-free and can run offline.

Letta exposes MCP tools with names such as
`mcp__knolo__knolo_search` and `mcp__knolo__knolo_verify`. The session owns
the MCP connection and closes it when the session is disposed.

Letta memory blocks preserve an agent's own long-term context. Knolo supplies
retrievable, pinned knowledge and a receipt showing which image and query
produced the evidence. The receipt is an integrity record; it does not prove
that a retrieved claim is true.

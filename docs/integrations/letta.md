# Letta Agent SDK

The [Letta Agent SDK](https://docs.letta.com/agent-sdk/mcp) (`@letta-ai/letta-agent-sdk@0.8.93`) can launch the published Knolo MCP server over stdio as a session-scoped tool server. The example is [`examples/letta`](../../examples/letta/README.md). Knolo does not call a model and does not read an API key. The host owns the model and the Letta session.

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.4` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

## Session configuration

Pass `knolo` in `mcpServers` when calling `client.createSession()` or `client.resumeSession()`. MCP servers in the Letta Agent SDK are session-scoped: the host process runs the stdio server and tools are not persisted on the Letta agent.

```js
import { LettaAgentClient } from '@letta-ai/letta-agent-sdk';

const client = new LettaAgentClient({
  backend: 'cloud',
  apiKey: process.env.LETTA_API_KEY,
});

const session = client.resumeSession(agentId, {
  mcpServers: {
    knolo: {
      command: 'npx',
      args: ['-y', '@knolo/mcp@0.2.4', '--config', '/absolute/path/knolo-mcp.json'],
    },
  },
  allowedTools: ['mcp__knolo__*'],
});
```

Letta prefixes discovered MCP tools as `mcp__<server>__<tool>`, so Knolo tools appear as `mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`, `mcp__knolo__knolo_verify`, and `mcp__knolo__knolo_status`. Replace `/absolute/path/knolo-mcp.json` with the absolute path to your config file. A missing or relative config path fails closed before the server starts.

## How Knolo receipts complement Letta memory blocks

Letta agents maintain mutable long-term state in memory blocks and archival memory across conversations. That state is meant to evolve as the agent learns.

A Knolo V5 Knowledge Image serves the opposite role: read-only, content-addressed reference knowledge whose bytes, state root, and policy root are pinned before the session starts. When a Letta agent queries Knolo through `mcp__knolo__knolo_search`, the server writes an `openclaw-knolo-query-v1` receipt (`qr_...`) before returning hits and attaches the `objectId`, byte offsets, and `sha256-` `stateRoot` to each excerpt. The agent can store a concise summary and the `qr_` receipt reference in its Letta memory blocks while downstream reviewers or later sessions can re-verify the exact pinned image and byte range with `knolo_verify` and `knolo_get`.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An unwritable `auditDir` returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test and SDK wiring note

`@letta-ai/letta-agent-sdk@0.8.93` requires Node.js 22.19 or newer and keeps its internal `connectMcpServers` helper unexported (`package.json` `exports` exposes only `.` and `./client`). Opening a live session requires either Letta Cloud (`LETTA_API_KEY`) or a local `@letta-ai/letta-code` app-server harness.

To keep continuous integration offline and model-free, [`examples/letta/smoke.mjs`](../../examples/letta/smoke.mjs) reuses the exact `mcpServers.knolo` stdio definition from [`examples/letta/config.mjs`](../../examples/letta/config.mjs) and talks MCP JSON-RPC directly over stdio (the same pattern as [`examples/mcp-stdio-client`](../../examples/mcp-stdio-client/README.md)):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
node examples/letta/smoke.mjs
```

The smoke checks fail-closed behavior for missing and relative config paths, lists the four expected tools, verifies the absence of graph tools, runs `knolo_status` and `knolo_search` for `enterprise refunds`, inspects the on-disk `openclaw-knolo-query-v1` receipt, runs `knolo_verify` and `knolo_get` on the cited byte range, and asserts `AUDIT_UNAVAILABLE` against an unwritable audit directory.

This repository does not publish a `@knolo/letta` package. Letta talks to `@knolo/mcp` directly over stdio.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).

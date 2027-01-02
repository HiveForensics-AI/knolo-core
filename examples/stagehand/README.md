# Stagehand

Stdio MCP configuration, agent wiring helper, and offline smoke test for using Knolo Knowledge Images inside [Stagehand](https://docs.stagehand.dev/v3/basics/agent) (`@browserbasehq/stagehand`).

`@knolo/mcp` runs locally over `stdio`, verifies pinned `sha256` and `stateRoot` digests before serving tools, and writes query receipts to `auditDir` without calling a model or opening network ports.

## Files

- [`knolo-mcp.example.json`](knolo-mcp.example.json): Sample Knolo MCP mount configuration (`agentId: "stagehand"`, `auditDir`, pinned `sha256` / `stateRoot`, and `policyPath`).
- [`knolo-stagehand.mjs`](knolo-stagehand.mjs): Helper that validates a pinned `--config` path fail-closed, constructs a `npx -y @knolo/mcp@0.2.6` stdio transport specification, drives `@knolo/mcp` over stdio JSON-RPC, and builds `stagehand.agent({ integrations: [client] })` options.
- [`smoke.mjs`](smoke.mjs): Offline Node.js smoke test that builds a temporary V5 Knowledge Image fixture, validates fail-closed config handling, connects to `@knolo/mcp` over stdio, and verifies `knolo_status`, `knolo_search`, `knolo_get`, `knolo_verify`, and `qr_` receipt files.

## Setup

### 1. Create a pinned Knolo MCP config

Copy [`knolo-mcp.example.json`](knolo-mcp.example.json) to `/absolute/knolo-mcp.json` and fill in your absolute `path`, `policyPath`, `auditDir`, `sha256`, and `stateRoot` values. Missing or relative paths fail closed.

### 2. Connect `@knolo/mcp` to `stagehand.agent()`

Pass a connected MCP `Client` into `stagehand.agent({ integrations: [...] })`:

```js
import { Stagehand } from '@browserbasehq/stagehand';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  buildStagehandKnoloServerSpec,
  createStagehandAgentOptions,
} from './knolo-stagehand.mjs';

const spec = buildStagehandKnoloServerSpec({
  configPath: '/absolute/knolo-mcp.json',
});

const client = new Client({ name: 'stagehand-knolo', version: '1.0.0' });
await client.connect(
  new StdioClientTransport({
    command: spec.command,
    args: spec.args,
  })
);

const stagehand = new Stagehand({ env: 'LOCAL' });
await stagehand.init();

const agent = stagehand.agent(
  createStagehandAgentOptions({
    client,
    model: 'anthropic/claude-sonnet-4-6',
  })
);

await agent.execute(
  'Check knolo_status and search our pinned runbook before filling the form.'
);
await client.close();
```

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/stagehand/smoke.mjs
```

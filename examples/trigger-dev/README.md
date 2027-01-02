# Trigger.dev

Trigger.dev v3/v4 durable task integration for `@knolo/mcp@0.2.7`. The Knolo
MCP server runs over stdio inside the Trigger.dev worker and does not need a
model API key. Your workflow owns any downstream LLM calls.

## Configuration

1. [`mcp.json`](mcp.json) pins the published Knolo MCP stdio server:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

2. [`trigger-task.ts`](trigger-task.ts) registers a durable Trigger.dev v3/v4
   task using `task` from `@trigger.dev/sdk` and the stdio runner in
   [`knolo-task.mjs`](knolo-task.mjs):

```ts
import { task } from '@trigger.dev/sdk';
import { createKnoloTriggerTask } from './knolo-task.mjs';

export const knoloVerifiedSearch = createKnoloTriggerTask(task, {
  id: 'knolo-verified-search',
  configPath: process.env.KNOLO_MCP_CONFIG,
});
```

Set `KNOLO_MCP_CONFIG` in the Trigger.dev worker environment to the absolute
in-container path of your `knolo-mcp.json`. Mount the pinned Knowledge Image,
policy file, and writable `auditDir` at absolute paths inside the worker image.
A missing or relative config path fails closed. Because Knolo MCP tools are
read-only, retries are safe and each search writes its own `qr_` receipt to
`auditDir`. Knolo does not listen on a port.

## Smoke Test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/trigger-dev/smoke.mjs
```

`smoke.mjs` validates `mcp.json` and `trigger-task.ts`, exercises fail-closed
payload validation in `knolo-task.mjs` (including `-0` limit rejection, empty
query, relative config path, and revoked Proxy inputs), confirms fail-closed
startup on a missing config, relative `--config`, tampered `sha256` pin, and
tampered image bytes, and executes `createKnoloTriggerTask` offline against
workspace `packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) and
[`examples/glama`](../glama/README.md). It does not call `npx`, does not
connect to Trigger.dev Cloud, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Trigger.dev integration](../../docs/integrations/trigger-dev.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

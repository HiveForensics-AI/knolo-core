# CopilotKit

In-process `@copilotkit/runtime/v2` server tools (`defineTool` + `BuiltInAgent`) backed by `@knolo/core` and `@knolo/tools`, plus notes on using a loopback HTTP/SSE bridge when connecting `@copilotkit/runtime` `mcpServers` to `@knolo/mcp`.

## Why `@knolo/mcp` is stdio-only vs. CopilotKit

`@knolo/mcp` speaks **stdio only** and does not open a listening socket or call external models (see [`packages/mcp/README.md`](../../packages/mcp/README.md)). Meanwhile, `@copilotkit/runtime/v2` `BuiltInAgent` connects to external `mcpServers` over **HTTP or SSE** (`type: "http"` or `type: "sse"`), not stdio.

Choose between two integration paths:

1. **In-process `@knolo/core` + `@knolo/tools` server tools (Recommended):**
   Mount the pinned V5 Knowledge Image inside your CopilotKit backend (`defineTool` + `BuiltInAgent`) with zero extra daemon, port, or IPC hop. Tool responses return structured `citations` (`imageId`, `objectId`, `stateRoot`, `receiptId`) and verification metadata directly to your React UI.
2. **Loopback-only HTTP/SSE bridge in front of `@knolo/mcp@0.2.6` (Alternative):**
   If you must register Knolo in `BuiltInAgent({ mcpServers: [...] })`, run a local HTTP/SSE MCP bridge process that spawns `npx -y @knolo/mcp@0.2.6 --config /absolute/path/to/knolo-mcp.json` over stdio.
   - **Security note:** Bind any bridge strictly to `127.0.0.1` (`localhost`), require bearer authentication if anything beyond loopback can reach it, and never expose unauthenticated local Knowledge Image mounts to a network interface.

## Backend wiring (`@copilotkit/runtime/v2`)

```ts
import { BuiltInAgent, defineTool } from '@copilotkit/runtime/v2';
import {
  createKnoloCopilotTools,
  loadKnoloConfigFile,
} from './knolo-tools.mjs';

const config = await loadKnoloConfigFile('/absolute/path/to/knolo-mcp.json');
const knolo = await createKnoloCopilotTools(config, { defineTool });

export const agent = new BuiltInAgent({
  model: 'openai:gpt-4o-mini',
  tools: knolo.tools,
});
```

Each `knolo_search` call writes an `openclaw-knolo-query-v1` receipt before returning hits and includes both `hits` and `citations` (`imageId`, `objectId`, `stateRoot`, `receiptId`) so a React frontend renderer can display the exact evidence digest and receipt id.

Receipts are integrity checks proving which pinned bytes and policy were queried — they do not mean a claim is true.

## Alternative: `BuiltInAgent` `mcpServers` config

If you run a loopback HTTP/SSE bridge wrapping `@knolo/mcp@0.2.6` on `127.0.0.1`:

```ts
import { BuiltInAgent } from '@copilotkit/runtime/v2';

export const agent = new BuiltInAgent({
  model: 'openai:gpt-4o-mini',
  mcpServers: [
    {
      type: 'http',
      url: 'http://127.0.0.1:3939/mcp',
    },
  ],
});
```

## Run the offline smoke test

From the repository root (Node.js 20+):

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node --test examples/copilotkit/smoke.mjs
```

The smoke test requires no LLM API keys and no network access. It builds a temporary fixture V5 Knowledge Image, mounts it through `createKnoloCopilotTools`, verifies `defineTool`-compatible tool definitions, executes `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify`, and confirms tampered/unpinned images fail closed with `IMAGE_INVALID`.

## Upstream CopilotKit docs submission

Submitting an upstream integration guide or PR to `CopilotKit/CopilotKit` is a manual step outside `knolo-core`.

## Related

- [`@knolo/tools` README](../../packages/knolo-tools/README.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [AI SDK example](../ai-sdk/README.md)

---

## License

Apache-2.0

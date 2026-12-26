# CopilotKit

In-process `@copilotkit/runtime/v2` server tools (`defineTool` + `BuiltInAgent`) backed by `@knolo/core` and `@knolo/tools`.

`@knolo/core` and `@knolo/tools` run directly inside your CopilotKit backend, verify pinned `sha256` / `stateRoot` digests before serving tools, and write query receipts without opening listening sockets, calling external models, or making network requests.

## Why in-process server tools

`@knolo/mcp` speaks **stdio only** and never opens a listening socket (`npx -y @knolo/mcp@0.2.6 --config /absolute/path/to/knolo-mcp.json`; see [`packages/mcp/README.md`](../../packages/mcp/README.md)). Mounting the Knowledge Image in-process with `createKnoloCopilotTools` + `defineTool` + `BuiltInAgent` keeps everything inside your CopilotKit runtime with zero extra daemon or IPC hop, and returns structured `citations` (`imageId`, `objectId`, `stateRoot`, `receiptId`) directly to your frontend.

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

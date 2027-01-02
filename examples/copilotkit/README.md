# CopilotKit

In-process server tools for [CopilotKit](https://docs.copilotkit.ai)
(`@copilotkit/runtime`) built directly over `@knolo/core` (`6.2.8`) and
`@knolo/tools` (`0.2.5`). Knolo does not call a model, does not read an API
key, and does not open a network port. The host owns the model and UI.

## Why in-process server tools instead of MCP HTTP/SSE

`@knolo/mcp@0.2.7` speaks stdio only (see
[`@knolo/mcp` README](../../packages/mcp/README.md)): it does not listen on a
port and has no remote URL. CopilotKit's `@copilotkit/runtime` `BuiltInAgent`
expects remote HTTP/SSE endpoints for `mcpServers`, whereas server tools run
directly inside the Node.js runtime process.

Mounting pinned Knowledge Images in-process with `@knolo/tools` avoids adding
an HTTP/SSE bridge, avoids exposing local mounts on a network port, and keeps
caller identity, SHA-256/stateRoot pins, policy, and the audit directory locked
on the server side. This example does not start a network listener or an
HTTP/SSE bridge.

If you need stdio MCP from a separate local host process instead of in-process
server tools, run `npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json`
over stdio only behind your trusted host process.

## Configuration

Copy [`knolo-mcp.example.json`](knolo-mcp.example.json) to an absolute path
outside the web root and fill in the absolute `path`, `policyPath`,
`auditDir`, and the exact `sha256` and `stateRoot` printed by
`knolo inspect`:

```json
{
  "agentId": "copilotkit-web",
  "auditDir": "/absolute/path/to/knolo-audit",
  "mounts": [
    {
      "id": "knowledge-pack",
      "path": "/absolute/path/to/knowledge.v5",
      "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "stateRoot": "sha256-0000000000000000000000000000000000000000000000000000000000000000",
      "policyPath": "/absolute/path/to/policy.json",
      "agents": ["copilotkit-web"],
      "principal": "mcp:reader"
    }
  ]
}
```

A missing or relative config path, an unpinned or tampered image, or an
unwritable `auditDir` fails closed. Tool arguments cannot override `agentId`,
mounted image paths, digests, or policies.

## Wiring into `@copilotkit/runtime`

In a CopilotKit Node.js server route, load the config once at startup and pass
the returned tools into `BuiltInAgent` (or `actions` into `CopilotRuntime`):

```js
import { BuiltInAgent, CopilotRuntime } from '@copilotkit/runtime';
import {
  createKnoloCopilotKitTools,
  loadKnoloCopilotKitConfigFile,
} from './knolo-tools.mjs';

const config = await loadKnoloCopilotKitConfigFile(
  process.env.KNOLO_MCP_CONFIG
);
const knolo = await createKnoloCopilotKitTools(config);

// CopilotKit v1.50+ BuiltInAgent server tools:
const agent = new BuiltInAgent({
  model: 'openai/gpt-4o-mini',
  tools: knolo.tools,
});

// Or CopilotRuntime server actions:
export const runtime = new CopilotRuntime({
  actions: () => knolo.actions,
});
```

In a standalone app outside this monorepo, install `@knolo/core@^6.2.8` and
`@knolo/tools@^0.2.5` and import `KnoloOpenClawService`, `KnoloPluginError`,
and `KNOLO_SEARCH_DESCRIPTION` from `@knolo/tools`.

## Rendering structured citations and receipts in React

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits and returns UI-ready `citations`
alongside `hits` and per-pack `receipts`. Render them inside your CopilotKit
React UI (for example via `useRenderToolCall` for `knolo_search`) with
`imageId`, `objectId`, `stateRoot`, and `receiptId`.

To export a portable receipt bundle and generate a `knolo-verified-answer-v1`
citation object for offline auditing:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out ./bundle.json
npx -y @knolo/cli@6.2.14 receipt verify ./bundle.json --pack /absolute/knowledge.v5
npx -y @knolo/cli@6.2.14 receipt cite ./bundle.json --pack /absolute/knowledge.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy root.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/tools`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node --test examples/copilotkit/smoke.mjs
```

`smoke.mjs` validates `knolo-mcp.example.json`, mounts two pinned V5 Knowledge
Images (`examples/glama/demo.v5` and a temporary billing fixture), calls
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get` directly
through both `tools[].execute` and `actions[].handler`, checks per-pack
`qr_` receipts matching hits, exports/verifies/cites a portable receipt bundle
(`knolo-verified-answer-v1`), and tests fail-closed error paths. No LLM or
network call is made.

## Related

- [`@knolo/tools` README](../../packages/knolo-tools/README.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0

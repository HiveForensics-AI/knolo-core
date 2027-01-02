# Letta Agent SDK

The Letta Agent SDK can attach the published Knolo MCP server to a session over
stdio. The example is [`examples/letta`](../../examples/letta/README.md) with
[`examples/letta/mcp-servers.json`](../../examples/letta/mcp-servers.json) and
[`examples/letta/session.mjs`](../../examples/letta/session.mjs). Knolo does
not call a model and does not read a Letta API key. The host owns the Letta
session and model.

Pass `mcpServers.knolo` when opening or resuming a session with
`@letta-ai/letta-agent-sdk@0.8.123`:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

```js
import { LettaAgentClient } from '@letta-ai/letta-agent-sdk';
import { buildLettaSessionOptions } from './examples/letta/session.mjs';

const client = new LettaAgentClient({
  backend: 'cloud',
  apiKey: process.env.LETTA_API_KEY,
});

const session = client.resumeSession(
  process.env.LETTA_AGENT_ID,
  buildLettaSessionOptions('/absolute/knolo-mcp.json')
);
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative config path
fails closed before the server serves tools. `@knolo/mcp@0.2.7` is the npm
release. The server speaks stdio only, does not listen on a port, and has no
remote URL.

## How Knolo receipts complement Letta memory blocks

Letta agents persist mutable memory blocks across turns, which is useful for
long-term preferences and working notes, while Knolo exposes immutable,
content-addressed V5 Knowledge Images with policy enforcement and audit
receipts. When a Letta agent retrieves a fact through `knolo_search` or
`knolo_get`, recording the returned `qr_` receipt id and `sha256-` `stateRoot`
in the response or memory note keeps the evidence traceable to a specific
pinned image without mutating the image itself.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A tampered
`sha256`, tampered `stateRoot`, or modified image file fails closed with
`IMAGE_INVALID`.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/letta/smoke.mjs
```

Because starting a Letta Agent SDK session requires a configured Letta backend
and model credentials, the offline smoke test validates `mcp-servers.json` and
`session.mjs` directly and drives the local `@knolo/mcp` stdio server using the
same `examples/mcp-stdio-client` stdio pattern without calling any network
service.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Letta Agent SDK MCP
documentation is at https://docs.letta.com/agent-sdk/mcp.

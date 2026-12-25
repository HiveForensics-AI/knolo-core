# Letta

Letta can launch the published Knolo MCP server over stdio and expose it as
session tools. The example is
[`examples/letta/settings.json`](../../examples/letta/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Letta Agent SDK clients accept a per-session `mcpServers` map with stdio,
Streamable HTTP and SSE servers. Add the `mcpServers.knolo` entry:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Letta uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.

The host-side API for passing `mcpServers` differs between Letta SDK
versions and tools (`letta` Python/TypeScript SDK, `letta run`, ADE). This
page documents the config block and a model-free smoke; it does not claim a
specific SDK call signature. See the [Letta Agent SDK docs](https://docs.letta.com)
for the session API of the version you use.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.

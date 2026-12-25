# Eclipse Theia AI

Eclipse Theia AI can launch the published Knolo MCP server over stdio. The
example is [`examples/theia/mcp.json`](../../examples/theia/mcp.json). Knolo
does not call a model and does not read an API key. The host owns the model.

Theia's `@theia/ai-mcp` extension reads MCP servers from the
`ai-features.mcp.mcpServers` preference map. Add the `knolo` entry from the
example in **Preferences -> MCP Servers Configuration** (with `@theia/mcp-ui`)
or in the Theia settings JSON:

```json
{
  "ai-features.mcp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "autostart": true
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Theia uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL. Theia also supports `env` and remote `serverUrl`
entries; this local stdio example uses neither.

`autostart` defaults to true and starts the server after the Theia
application restarts. In a running session, start it with **MCP: Start MCP
Server** unless autostart already launched it. Browser-hosted deployments stop
frontend-scoped stdio servers when the connection disconnects, including on
tab refresh; autostart entries restart on reconnect.

Theia AI exposes these tool functions to prompt templates as
`~{mcp_knolo_knolo_search}`, `~{mcp_knolo_knolo_get}`,
`~{mcp_knolo_knolo_verify}`, and `~{mcp_knolo_knolo_status}`. With a `kar`
block in the Knolo config they also include `~{mcp_knolo_knolo_kar_evaluate}`,
`~{mcp_knolo_knolo_kar_verify}`, and `~{mcp_knolo_knolo_cortex_verify}`. A
prompt template and its tool approval policy decide when a tool runs.

Pins, policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/theia/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Theia AI MCP
configuration is documented at
https://github.com/eclipse-theia/theia/blob/master/packages/ai-mcp/README.md.

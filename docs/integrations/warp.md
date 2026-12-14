# Warp

Warp can launch the published Knolo MCP server over stdio. The example is
[`examples/warp/.mcp.json`](../../examples/warp/.mcp.json). Knolo does not call
a model and does not read an API key. The host owns the model.

Add the `mcpServers.knolo` entry through **Settings > Agents > MCP servers >
+ Add** and paste the JSON snippet, or place it in the global
`~/.warp/.mcp.json` or project-scoped `.warp/.mcp.json` at the repository
root. Project-scoped servers never auto-spawn and must be toggled on per
session from the MCP servers page. Global Warp servers auto-spawn by default.

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Warp uses.
`@knolo/mcp@0.2.4` is the npm release. Warp launches the command and shuts it
down on exit. The server does not listen on a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/warp/smoke.mjs
```

The smoke test does not call `npx` or contact the network. Server configuration
is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).

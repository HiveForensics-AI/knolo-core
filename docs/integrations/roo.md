# Roo Code

Roo Code can launch the published Knolo MCP server over stdio. The example is
[`examples/roo/mcp.json`](../../examples/roo/mcp.json). Knolo does not call a
model and does not read an API key. The host owns the model.

Copy the sample to `.roo/mcp.json` at the repository root (project-level), or
add the entry to `mcp_settings.json` in the Roo Code extension's global storage
(user-level):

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
      ],
      "disabled": false
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Roo Code uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL. Save the file and Roo Code reconnects the server; the
MCP servers view shows the connection state.

Roo Code starts a project-level `.roo/mcp.json` command when a task starts, so
enable it only in trusted repositories.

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
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Roo Code MCP
configuration is documented at
https://docs.roocode.com/features/mcp/using-mcp-in-roo.

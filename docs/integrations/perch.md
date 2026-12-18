# Perch

Perch (desktop app and the `perch` CLI) can launch the published Knolo MCP
server over stdio. The example is
[`examples/perch/mcp_config.json`](../../examples/perch/mcp_config.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `servers.knolo` entry to `~/.perch/mcp.json` for every session on this
machine, or to a `.perch/mcp.json` file inside a workspace folder to scope it
to that folder (a folder entry with the same server name overrides the global
one), or add it under **Settings → Connections → Custom server** in the
desktop app:

```json
{
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Perch uses.
`@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port.
There is no remote URL.

Perch namespaces tools as `mcp__<serverName>__<toolName>`, so the connected
tools appear as `mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`,
`mcp__knolo__knolo_verify`, and `mcp__knolo__knolo_status`. In the CLI,
`/mcp` (the same list as `/connectors`) shows the connected tools. After
editing the file, use **Reconnect all** in the desktop app or restart Perch.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments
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
node examples/perch/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

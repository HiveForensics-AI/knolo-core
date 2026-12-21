# Perch

MCP server config for [Perch](https://www.perchai.app/) (desktop app and the
`perch` CLI). The server runs over stdio and does not need an API key. Perch
owns the model; Knolo does not call one.

## Configuration

Perch saves connectors in `~/.perch/mcp.json` (global, every session on this
machine) or in a `.perch/mcp.json` file inside a workspace folder
(folder-scoped, overrides the global entry by server name). The sample is
[`mcp_config.json`](mcp_config.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP
config pointing at a pinned local Knowledge Image. The config path must be
absolute; a missing or relative path fails closed. `npx` and Node 20+ must be
on the `PATH` Perch uses. The server does not listen on a port.

In the desktop app, add it under **Settings → Connections → Custom server**,
or paste the entry into the file and use **Reconnect all**. In the CLI, run
`/mcp` (the same list as `/connectors`) to inspect the connected tools.

Perch namespaces tools as `mcp__<serverName>__<toolName>`, so this entry shows
up as `mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`,
`mcp__knolo__knolo_verify`, and `mcp__knolo__knolo_status`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/perch/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not
contact the network.

## Related

- [Perch integration](../../docs/integrations/perch.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

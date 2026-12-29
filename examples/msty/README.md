# Msty Studio

MCP tool config for [Msty Studio](https://msty.ai). The server runs over stdio,
does not need an API key, and is launched by the Msty desktop app. The host owns
the model; Knolo does not call a model.

## Configuration

In Msty Studio, open **Toolbox → Tools**, choose **Add New Tool**, and select
**STDIO / JSON**. Name the tool `knolo` and paste the JSON object in
[`mcp_tool.json`](mcp_tool.json):

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
  "env": {}
}
```

Msty takes the tool configuration as a single JSON object with `command`,
`args`, and optional `env`; it is not an `mcpServers` wrapper. Use **Test
tool** to check the connection, then **Save**. Add the tool to a toolset and
select that toolset in a conversation; the model must support tool calling.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be available to the Msty desktop app. The
server does not listen on a port, so there is no remote URL to configure.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/msty/smoke.mjs
```

`smoke.mjs` validates the single-tool JSON shape and the pinned command, mounts
the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, and
`knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not call
`npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Msty integration](../../docs/integrations/msty.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

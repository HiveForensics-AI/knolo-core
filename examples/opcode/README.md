# opcode

MCP server config for [opcode](https://github.com/winfunc/opcode), a GUI app
and toolkit for Claude Code. The server runs over stdio and does not need an
API key.

opcode manages MCP servers from a central UI. In the app, use
**Menu -> MCP Manager -> Add Server -> Configure**. opcode's README documents
three ways to add a server: add servers manually or via JSON, import from a
Claude Desktop configuration, and test connections before using. It does not
document the JSON field names, so this example holds the entry in the
Claude Desktop `mcpServers` shape that the documented import consumes:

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

To use the import path, save [`mcp.json`](mcp.json) with your real config path
and import it from the MCP Manager. To add the server manually, enter the same
`command` and `args` values in the **Add Server** form and test the connection
before using it.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` opcode uses. The server
does not listen on a port.

## Tool use

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to the audit
directory before it returns hits. A receipt is an integrity check. It does not
mean a claim is proven.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/opcode/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx`, opcode, or the network.

## Related

- [opcode integration](../../docs/integrations/opcode.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- opcode MCP Manager documentation: https://github.com/winfunc/opcode

---

## License

Apache-2.0

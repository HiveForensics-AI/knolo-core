# Forge

MCP server config for [Forge](https://github.com/tailcallhq/forgecode), an
AI-enhanced terminal development environment. The server runs over stdio and
does not need an API key.

Forge reads MCP servers from `.mcp.json` in your project directory (global
config lives at `~/forge/.mcp.json`; the project-local file takes precedence).
Each entry has a `command`, `args`, and `env`, or a `url` for a remote server.
The sample is [`mcp.json`](mcp.json):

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

Save the file as `.mcp.json` at the project root, or import it with
`forge mcp import`. Check the registration with `forge mcp list` and
`forge mcp show`, and reload after edits with `forge mcp reload`.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Forge uses. The server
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
node examples/forge/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx`, Forge, or the network.

## Related

- [Forge integration](../../docs/integrations/forge.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Forge MCP documentation: https://github.com/tailcallhq/forgecode

---

## License

Apache-2.0

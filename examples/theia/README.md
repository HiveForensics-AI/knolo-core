# Eclipse Theia AI

MCP server settings for [Eclipse Theia AI](https://theia-ide.org/docs/user_ai/#mcp-integration).
The server runs over stdio and does not need an API key.

## Configuration

Theia's `@theia/ai-mcp` package stores MCP servers in the
`ai-features.mcp.mcpServers` preference map. Open **Preferences** and edit
**MCP Servers Configuration** (the `@theia/mcp-ui` preference view), or add
the snippet from [`mcp.json`](mcp.json) to your Theia settings JSON:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Theia uses. The server
does not listen on a port.

Each server needs a unique id (`knolo` here), `command`, and `args`.
`autostart: true` starts the server after the Theia application restarts; a
manually started server uses the **MCP: Start MCP Server** command. In
browser deployments, refreshing the tab terminates local stdio child
processes until the connection returns and autostart-tagged servers restart.

## Tool use

Theia AI exposes MCP tool functions to prompt templates with the documented
`~{mcp_<server>_<tool>}` syntax. For server id `knolo`, the prompt functions
are `~{mcp_knolo_knolo_search}`, `~{mcp_knolo_knolo_get}`,
`~{mcp_knolo_knolo_verify}`, and `~{mcp_knolo_knolo_status}`. Let the agent's
own template and approval policy decide when to call them.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/theia/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx`, `theia`, or the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Theia AI integration](../../docs/integrations/theia.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Theia AI MCP docs: `packages/ai-mcp/README.md` in `eclipse-theia/theia`

---

## License

Apache-2.0

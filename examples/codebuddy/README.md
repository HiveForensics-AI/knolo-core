# CodeBuddy

MCP server config for Tencent Cloud CodeBuddy (CodeBuddy Code IDE / CLI). The server runs over stdio and does not need
an API key.

## Configuration

CodeBuddy reads MCP servers from `.codebuddy/mcp.json` in the project root, or the user-level `~/.codebuddy/mcp.json` (`%USERPROFILE%\.codebuddy\mcp.json` on Windows) for all projects. Project-scope servers require user approval on first connection. The sample is
[`.codebuddy/mcp.json`](.codebuddy/mcp.json); copy it into place, or merge the `mcpServers.knolo`
entry into your existing file:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "type": "stdio"
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` CodeBuddy uses. The
server does not listen on a port.

Do not pre-approve Knolo tools: `knolo_search` writes a query receipt to the
audit directory, so each call should ask for approval first.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/codebuddy/smoke.mjs
```

`smoke.mjs` validates `.codebuddy/mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not
contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [CodeBuddy integration](../../docs/integrations/codebuddy.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [CodeBuddy MCP documentation](https://www.workbuddy.ai/docs/ide/User-guide/MCP)

---

## License

Apache-2.0

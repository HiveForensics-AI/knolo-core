# cline

MCP server config for [Cline](https://cline.bot) in VS Code. The server runs
over stdio and does not need an API key.

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "env": {},
      "disabled": false,
      "autoApprove": [
        "knolo_search",
        "knolo_get",
        "knolo_verify",
        "knolo_status"
      ],
      "timeout": 60
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH VS Code uses.

## Install

In VS Code, open the Cline panel, choose **MCP Servers -> Configure MCP
Servers**, and add the `mcpServers.knolo` entry to `cline_mcp_settings.json`.
Cline restarts the server when the settings file changes; the `knolo` server
should appear connected in the MCP Servers list.

`autoApprove` lists only the four read-only core tools, so Cline can call
them without a per-call approval prompt. Remove entries from `autoApprove`
if you prefer to approve each call manually.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

The smoke test validates this settings file, runs the workspace MCP server
against the pinned `examples/glama` image, checks the MCP handshake and a
`knolo_search` receipt, and confirms a missing config fails closed. Pass
`--offline` to validate the settings file only.

## Related

- [Cline integration](../../docs/integrations/cline.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

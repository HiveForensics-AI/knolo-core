# roo

MCP server config for [Roo Code](https://roocode.com) in VS Code. The
server runs over stdio and does not need an API key.

## Configuration

`.roo/mcp.json` (project-level):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "env": {},
      "disabled": false,
      "alwaysAllow": [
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

Copy `.roo/mcp.json` into your workspace `.roo/` directory for a
project-level server, or add the `mcpServers.knolo` entry to the global
Roo Code MCP settings (**Roo Code -> MCP Servers -> Edit Global MCP**).
Roo Code loads the server when the config changes; `knolo` should appear
connected in the MCP Servers list.

`alwaysAllow` lists only the four read-only core tools, so Roo Code can
call them without a per-call approval prompt. Remove entries from
`alwaysAllow` if you prefer to approve each call manually.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
```

The smoke test validates this config, runs the workspace MCP server
against the pinned `examples/glama` image, checks the MCP handshake and a
`knolo_search` receipt, and confirms a missing config fails closed. Pass
`--offline` to validate the config file only.

## Related

- [Roo Code integration](../../docs/integrations/roo-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

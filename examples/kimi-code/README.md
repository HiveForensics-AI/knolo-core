# Kimi Code

MCP server config for [Kimi Code CLI](https://github.com/MoonshotAI/kimi-code).
The server runs over stdio and does not need an API key.

## Configuration

Kimi Code reads user MCP servers from `~/.kimi-code/mcp.json` (or
`$KIMI_CODE_HOME/mcp.json` when `KIMI_CODE_HOME` is set) and project servers
from `.kimi-code/mcp.json` at the repository root. A project entry with the
same name overrides the user entry. The sample is [`mcp.json`](mcp.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Kimi Code uses. The
server does not listen on a port. You can also run `/mcp-config` in the TUI to
add the server interactively.

Kimi Code names MCP tools `mcp__<server>__<tool>`, so server `knolo` exposes
`mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`, `mcp__knolo__knolo_verify`,
and `mcp__knolo__knolo_status` (and a `mcp__knolo__<kar-tool>` entry when the
config has a `kar` block). Tools load on demand by default; session startup
waits at most 2 seconds for initial discovery. Project-level stdio servers run
only in trusted workspaces, and trust is required with `KIMI_CODE_TRUST_WORKSPACE=1`
in headless runs.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/kimi-code/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx`, `kimi`, or the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Kimi Code integration](../../docs/integrations/kimi-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Kimi Code MCP docs: `docs/en/customization/mcp.md` in `MoonshotAI/kimi-code`

---

## License

Apache-2.0

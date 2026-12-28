# antigravity

MCP config for [Antigravity CLI](https://docs.antigravity.dev), the
Antigravity App, and the Antigravity IDE. All three read the same
`mcpServers` shape. The Knolo MCP server runs over stdio and does not
need an API key.

## Configuration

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

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH.

## Install

Copy the `mcpServers.knolo` block into the Antigravity global config at
`~/.gemini/config/mcp_config.json`, or place `mcp_config.json` in
`.agents/` at the workspace root. In the CLI, `/mcp` opens the MCP manager.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
node examples/antigravity/smoke.mjs
```

The smoke runs offline. It checks that `mcp_config.json` starts the pinned
published `@knolo/mcp` release with an absolute `--config` path, then drives
the workspace server over stdio against the pinned `examples/glama` image:
initialize, tools/list, `knolo_status`, a `knolo_search` that returns a `qr_`
receipt into the audit directory, and a missing config that fails closed. The
root `npm test` runs the same file.

## Related

- [Gemini CLI and Antigravity CLI integration](../../docs/integrations/gemini-cli.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [`examples/gemini`](../gemini) for the Gemini CLI extension manifest

---

## License

Apache-2.0

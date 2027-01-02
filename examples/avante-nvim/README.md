# Avante.nvim

Neovim Lua MCP configuration for [avante.nvim](https://github.com/yetone/avante.nvim).
The Knolo MCP server runs over stdio through `@knolo/mcp@0.2.7` and does not
need a model API key. Avante owns the model provider.

## Configuration

`avante.nvim` integrates external stdio MCP servers in Neovim through
`ravitemer/mcphub.nvim` using `system_prompt` and `custom_tools`.

1. Copy [`avante-mcp.json`](avante-mcp.json) to `~/.config/avante/avante-mcp.json`
   (or merge `mcpServers.knolo` into your existing MCP servers JSON):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "disabled": false
    }
  }
}
```

2. Load the [`avante-mcp.lua`](avante-mcp.lua) `lazy.nvim` spec in your Neovim
   plugin directory (for example `~/.config/nvim/lua/plugins/avante-mcp.lua`).

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. JSON client blocks do not
expand `~`, and a missing or relative path fails closed. `npx` and Node 20+
must be on the `PATH` Neovim inherits. Knolo does not listen on a port.

## Smoke Test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/avante-nvim/smoke.mjs
```

`smoke.mjs` validates `avante-mcp.json` and `avante-mcp.lua`, confirms
fail-closed startup on a missing config, a relative `--config` path, a tampered
`sha256` pin, and tampered image bytes, and drives the workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) server over
stdio against the pinned demo image in [`examples/glama`](../glama/README.md).
It checks `initialize`, `tools/list`, `knolo_status`, `knolo_verify`,
`knolo_search`, `knolo_get` citation retrieval, and the `openclaw-knolo-query-v1`
`qr_` receipt written to `auditDir`. It does not start Neovim, does not call
`npx`, and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Avante.nvim integration](../../docs/integrations/avante-nvim.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

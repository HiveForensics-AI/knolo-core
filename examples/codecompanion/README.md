# CodeCompanion.nvim

Native MCP server config for [CodeCompanion.nvim](https://codecompanion.olimorris.dev/configuration/mcp)
in Neovim. The server runs over stdio and does not need an API key.

## Configuration

Add the `mcp` block from [`codecompanion.lua`](codecompanion.lua) to your
Neovim `codecompanion` setup:

```lua
require("codecompanion").setup({
  mcp = {
    servers = {
      knolo = {
        cmd = {
          "npx",
          "-y",
          "@knolo/mcp@0.2.6",
          "--config",
          "/absolute/knolo-mcp.json",
        },
      },
    },
    opts = {
      default_servers = { "knolo" },
    },
  },
})
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Neovim uses. Listing
`"knolo"` in `mcp.opts.default_servers` starts the server automatically when you
open a chat buffer; omit `default_servers` if you prefer starting it on demand
with `/mcp`. The server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/codecompanion/smoke.mjs
```

`smoke.mjs` validates `codecompanion.lua`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search`
over stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not contact
the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [CodeCompanion.nvim MCP documentation](https://codecompanion.olimorris.dev/configuration/mcp)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

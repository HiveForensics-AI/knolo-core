# mcphub.nvim (Neovim)

Launch the published Knolo MCP server (`@knolo/mcp@0.2.5`) from
[mcphub.nvim](https://github.com/ravitemer/mcphub.nvim) over stdio so Neovim
agents (such as Avante.nvim and CodeCompanion.nvim) can query a pinned local
Knowledge Image with verifiable receipts.

Knolo does not call a model and does not read an API key. The host owns the
model.

## Setup

1. Copy the `knolo` entry from `servers.json` into `~/.config/mcphub/servers.json`
   (or whichever `config` path is passed to `require("mcphub").setup(...)`):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

2. Point `mcphub.nvim` at that file in your Neovim config (`init.lua`):

```lua
require("mcphub").setup({
  config = vim.fn.expand("~/.config/mcphub/servers.json"),
})
```

3. Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
   config referencing a pinned local Knowledge Image. A missing or relative
   config path fails closed.

A receipt is an integrity check. It does not mean a claim is proven.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mcphub-nvim/smoke.mjs
```

`smoke.mjs` validates `servers.json`, starts the workspace `@knolo/mcp` server
over stdio against `examples/glama/demo.v5`, runs `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, and `knolo_search`, confirms a `qr_` receipt
file is written to `auditDir`, and checks that a missing config fails closed.

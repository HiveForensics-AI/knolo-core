-- CodeCompanion.nvim native MCP server config for @knolo/mcp (stdio).
-- Add this block to your Neovim CodeCompanion plugin setup (e.g. lua/plugins/codecompanion.lua).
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

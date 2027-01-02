-- lazy.nvim plugin spec wiring yetone/avante.nvim to Knolo (@knolo/mcp@0.2.7)
-- over stdio via ravitemer/mcphub.nvim and avante-mcp.json.
-- Knolo does not call a model and does not read an API key; Avante owns the model.
-- A receipt is an integrity check. It does not mean a claim is proven.
return {
  {
    "ravitemer/mcphub.nvim",
    dependencies = {
      "nvim-lua/plenary.nvim",
    },
    build = "npm install -g mcp-hub@latest",
    config = function()
      require("mcphub").setup({
        -- Point to a copy of examples/avante-nvim/avante-mcp.json whose --config
        -- argument is replaced with your absolute /absolute/knolo-mcp.json path.
        config = vim.fn.expand("~/.config/avante/avante-mcp.json"),
      })
    end,
  },
  {
    "yetone/avante.nvim",
    event = "VeryLazy",
    version = false,
    dependencies = {
      "nvim-lua/plenary.nvim",
      "MunifTanjim/nui.nvim",
      "ravitemer/mcphub.nvim",
    },
    opts = {
      -- Configure your own Avante model provider in your Neovim config.
      system_prompt = function()
        local ok, mcphub = pcall(require, "mcphub")
        if not ok then
          return ""
        end
        local hub = mcphub.get_hub_instance()
        if hub and hub:is_ready() then
          return hub:get_active_servers_prompt()
        end
        return ""
      end,
      custom_tools = function()
        local ok, ext = pcall(require, "mcphub.extensions.avante")
        if not ok then
          return {}
        end
        return {
          ext.mcp_tool(),
        }
      end,
    },
  },
}

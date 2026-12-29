-- Run from the repository root with nvim --headless -u NONE -i NONE -n -l examples/neovim/smoke.lua
local client = dofile('examples/neovim/knolo.lua')
local demo = vim.fn.fnamemodify('examples/glama', ':p')
local pins = vim.json.decode(table.concat(vim.fn.readfile(demo .. 'pins.json'), '\n'))
local dir = vim.fn.tempname() .. ' knolo test'
local opts = {
  server = vim.fn.fnamemodify('packages/mcp/bin/knolo-mcp.mjs', ':p'),
  config = dir .. '/config.json',
}

local function run()
  vim.fn.mkdir(dir, 'p', 448)
  local config = {
    agentId = 'neovim',
    auditDir = dir,
    mounts = { {
      id = 'demo',
      path = demo .. 'demo.v5',
      sha256 = pins.sha256,
      stateRoot = pins.stateRoot,
      principal = 'mcp:reader',
      policyPath = demo .. 'policy.json',
      agents = { 'neovim' },
    } },
  }
  assert(vim.fn.writefile({ vim.json.encode(config) }, opts.config) == 0)
  client.setup(opts)
  local original = vim.api.nvim_get_current_buf()
  vim.cmd('KnoloSearch refunds')
  assert(vim.wait(18000, function()
    return vim.api.nvim_get_current_buf() ~= original
  end), 'No result buffer')
  assert(not vim.bo.modifiable and not vim.bo.modeline)
  local text = table.concat(vim.api.nvim_buf_get_lines(0, 0, -1, false), '\n')
  assert(text:find('30 days', 1, true), text)
  assert(text:find(pins.stateRoot, 1, true), 'Missing evidence pin')
  local receipt = assert(text:match('qr_%x+'), 'Missing receipt ID')
  assert(vim.fn.filereadable(dir .. '/' .. receipt .. '.json') == 1)
  vim.cmd('close')
  assert(vim.api.nvim_get_current_buf() == original)

  opts.config = dir .. '/missing.json'
  local failure
  client.search(opts, 'refunds', function(err) failure = err end)
  assert(vim.wait(18000, function() return failure ~= nil end), 'Expected failed query')
  assert(failure:find('exited before returning evidence', 1, true), failure)
  assert(vim.api.nvim_get_current_buf() == original)
end

local ok, err = pcall(run)
vim.fn.delete(dir, 'rf')
assert(ok, err)
print('Neovim: search, pinned evidence, receipt, scratch buffer and missing config passed')

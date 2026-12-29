-- Native Neovim client for the read-only knolo_search tool. One job per query.
local M = {}

local function render(result)
  local lines = {}
  for _, hit in ipairs(result.hits) do
    table.insert(lines, hit.imageId .. ' / ' .. hit.objectId)
    table.insert(lines, hit.stateRoot)
    table.insert(lines, hit.receiptId)
    vim.list_extend(lines, vim.split(hit.excerpt, '\n', { plain = true }))
    table.insert(lines, '')
  end
  if #lines == 0 then lines = { 'No matching evidence.' } end
  local buf = vim.api.nvim_create_buf(false, true)
  vim.bo[buf].bufhidden = 'wipe'
  vim.bo[buf].modeline = false
  vim.api.nvim_buf_set_lines(buf, 0, -1, false, lines)
  vim.bo[buf].modifiable = false
  vim.cmd('botright split')
  vim.api.nvim_win_set_buf(0, buf)
  vim.wo.wrap = true
  vim.keymap.set('n', 'q', '<cmd>close<cr>', { buffer = buf, silent = true })
end

function M.search(opts, query, done)
  local cmd = { opts.node or 'node', opts.server, '--config', opts.config }
  local partial, finished, job, timer = '', false, nil, nil
  local function finish(err, result)
    if finished then return end
    finished = true
    if timer then timer:stop() end
    if job and job > 0 then pcall(vim.fn.jobstop, job) end
    vim.schedule(function() done(err, result) end)
  end

  local function send(id, method, params)
    local msg = { jsonrpc = '2.0', id = id, method = method, params = params }
    vim.fn.chansend(job, vim.json.encode(msg) .. '\n')
  end

  local function receive(line)
    local msg = vim.json.decode(line)
    if msg.error then return finish(msg.error.message) end
    if msg.id == 1 then
      assert(msg.result.serverInfo.name == 'knolo', 'Expected Knolo server')
      send(nil, 'notifications/initialized')
      send(2, 'tools/call', {
        name = 'knolo_search',
        arguments = { query = query, limit = 4 },
      })
    elseif msg.id == 2 then
      local result = msg.result
      if result.isError then return finish(result.content[1].text) end
      assert(type(result.structuredContent.hits) == 'table', 'Missing search hits')
      finish(nil, result.structuredContent)
    end
  end

  local ok, id = pcall(vim.fn.jobstart, cmd, {
    on_stdout = function(_, data)
      if finished then return end
      -- jobstart can split a single JSON message over multiple callbacks.
      data[1] = partial .. data[1]
      partial = table.remove(data)
      for _, line in ipairs(data) do
        if not finished and line ~= '' then
          local parsed, err = pcall(receive, line)
          if not parsed then return finish(tostring(err)) end
        end
      end
    end,
    on_exit = function(_, code)
      finish('Knolo exited before returning evidence (code ' .. code .. ')')
    end,
  })
  if not ok or id <= 0 then return finish('Could not start Node and Knolo') end
  job = id
  timer = vim.defer_fn(function() finish('Knolo query timed out') end, 15000)
  send(1, 'initialize', {
    protocolVersion = '2025-11-25',
    capabilities = vim.empty_dict(),
    clientInfo = { name = 'neovim-knolo', version = '1.0.0' },
  })
end

function M.setup(opts)
  vim.api.nvim_create_user_command('KnoloSearch', function(args)
    M.search(opts, args.args, function(err, result)
      if err then return vim.notify(err, vim.log.levels.ERROR) end
      render(result)
    end)
  end, { nargs = '+', desc = 'Search pinned Knolo evidence' })
end

return M

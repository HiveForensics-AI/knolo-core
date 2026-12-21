# Search a pinned image from Neovim

Run `:KnoloSearch refunds` to open a read-only split with excerpts, object IDs,
state roots and receipt IDs. Press `q` to close it. The command sends the query
you type over stdio to a local Knolo process. It never reads the current buffer,
uses a model, or opens a network listener.

## Try it offline

Use Neovim 0.10 or newer and Node.js 20 or newer. With the dependencies
installed at the repository root, build the server and start the headless test.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
nvim --headless -u NONE -i NONE -n -l examples/neovim/smoke.lua
```

The [smoke test](smoke.lua) runs the real editor command with the pinned
[Glama fixture](../glama/README.md). It checks the displayed refund terms,
the state root, the corresponding on-disk receipt, the scratch buffer settings
and the missing-config failure path. Its temporary files are removed on exit.

## Use your own image

Follow the [server configuration guide](../../packages/mcp/README.md) to set
up a trusted local config with image pins, policy, caller and a writable audit
directory. The query runs with that caller's permissions across its permitted
mounts. The audit directory can contain query text. Keep it private.

After the builds above, add this to your Neovim `init.lua`, adjusting both paths.

```lua
local repo = '/absolute/path/to/knolo-core'
dofile(repo .. '/examples/neovim/knolo.lua').setup({
  server = repo .. '/packages/mcp/bin/knolo-mcp.mjs',
  config = '/absolute/path/to/knolo-mcp.json',
  -- node = '/absolute/path/to/node', -- optional if node is on PATH
})
```

The [client](knolo.lua) starts a new server per query, requests up to four
matches, and stops after a response or a 15-second timeout. A result opens in
the current window's tab when the query finishes. No filename or editor command
is constructed from the returned evidence. A receipt checks integrity and
does not establish that a claim is true.

Apache-2.0

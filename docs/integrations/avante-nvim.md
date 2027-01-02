# Avante.nvim

Neovim users running [avante.nvim](https://github.com/yetone/avante.nvim) can
connect the published Knolo MCP server over stdio through `mcphub.nvim`. The
example files are [`examples/avante-nvim/avante-mcp.lua`](../../examples/avante-nvim/avante-mcp.lua)
and [`examples/avante-nvim/avante-mcp.json`](../../examples/avante-nvim/avante-mcp.json).
Knolo does not call a model and does not read an API key. Avante owns the model.

Add the `mcpServers.knolo` block to your MCP servers JSON (for example
`~/.config/avante/avante-mcp.json`):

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

Then wire `system_prompt` and `custom_tools` in `avante.nvim` with the
`lazy.nvim` Lua snippet in [`examples/avante-nvim/avante-mcp.lua`](../../examples/avante-nvim/avante-mcp.lua).

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. JSON blocks do not expand
`~`, and a missing or relative path fails closed. `npx` and Node 20+ must be
on the `PATH` Neovim uses. `@knolo/mcp@0.2.7` is the npm release. The server
does not listen on a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in `knolo-mcp.json`. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, an `objectId`, and the image `stateRoot`,
which can be passed to `knolo_get` to retrieve the cited evidence text.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. A hash,
state-root, or policy-root mismatch fails closed before MCP starts. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/avante-nvim/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Avante.nvim is documented
at https://github.com/yetone/avante.nvim.

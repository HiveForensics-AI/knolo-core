# gptme

[gptme](https://gptme.org) can launch the published Knolo MCP server over
stdio. The example is
[`examples/gptme/gptme.toml`](../../examples/gptme/gptme.toml).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `[mcp]` block to your project's `gptme.toml`, or to the global
config at `~/.config/gptme/config.toml`:

```toml
[mcp]
enabled = true
auto_start = true

[[mcp.servers]]
name = "knolo"
enabled = true
command = "npx"
args = ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` gptme uses.
`@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port.
There is no remote URL.

Check the merged configuration with `gptme-util mcp list` and
`gptme-util mcp test knolo` from your workspace directory, or `/mcp list`
inside a gptme session. See the
[gptme MCP documentation](https://gptme.org/docs/mcp.html) for the full
configuration reference, including how global, project, and per-conversation
layers combine.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/gptme/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

# Mistral Vibe

Mistral Vibe can launch the published Knolo MCP server over stdio. The example
is [`examples/mistral-vibe/config.toml`](../../examples/mistral-vibe/config.toml).
Knolo does not call a model and does not read an API key. The host owns the
model.

Append the `[[mcp_servers]]` entry to `~/.vibe/config.toml` (user) or
`.vibe/config.toml` (project root):

```toml
[[mcp_servers]]
name = "knolo"
transport = "stdio"
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Vibe uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL.

The same entry can be added from the shell with `vibe mcp add knolo
--transport stdio --command npx --arg=-y --arg @knolo/mcp@0.2.6 --arg=--config
--arg /absolute/knolo-mcp.json`. Vibe lists MCP server names up front and
finds their tools through tool search. The optional `prompt` field can describe
what a server is for; this example does not need it. A stdio server starts in
its `cwd`, else in the session folder. The Knolo example uses absolute paths.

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
node examples/mistral-vibe/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Vibe MCP server
configuration is documented in the Vibe self-documentation skill at
https://github.com/mistralai/mistral-vibe/blob/main/vibe/plugins/builtins/vibe/skills/vibe/SKILL.md.

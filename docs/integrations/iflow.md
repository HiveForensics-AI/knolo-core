# iFlow CLI

iFlow CLI can launch the published Knolo MCP server over stdio. The example
is [`examples/iflow/settings.json`](../../examples/iflow/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Merge the `mcpServers.knolo` entry into `~/.iflow/settings.json` (user
scope) or `.iflow/settings.json` in a project folder (project scope), or run
`iflow mcp add-json --scope user knolo '<json>'` with the same object:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "trust": false,
      "includeTools": [
        "knolo_search",
        "knolo_get",
        "knolo_verify",
        "knolo_status"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` iFlow CLI uses.
`@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port.
There is no remote URL.

`trust: false` keeps iFlow's confirmation prompt for Knolo tool calls.
`includeTools` whitelists the four read-only tools a mount without a `kar`
block exposes; a mount with a `kar` block also exposes `knolo_kar_evaluate`,
`knolo_kar_verify`, and `knolo_cortex_verify`, which must be added to the
list explicitly to be visible in iFlow. Pins, policy, and the audit
directory stay in the config file. Tool arguments cannot set the caller, the
image, or the policy.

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
node examples/iflow/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

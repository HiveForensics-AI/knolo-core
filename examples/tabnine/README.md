# Tabnine

MCP server config for the [Tabnine agent](https://tabnine.com). The server
runs over stdio and does not need an API key. The host owns the model.

## Configuration

The Tabnine agent reads MCP server definitions from the `mcpServers` key of
its settings files: `~/.tabnine/agent/settings.json` (user scope) or
`<project>/.tabnine/agent/settings.json` (workspace scope, trusted workspaces
only). The sample is [`settings.json`](settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "description": "Read-only search over a pinned local Knolo Knowledge Image.",
      "timeout": 30000,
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

The same server can be registered from the command line:

```bash
tabnine mcp add knolo npx -- -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Tabnine uses.
`@knolo/mcp@0.2.6` is the current npm release. `includeTools` allowlists the
four read-only Knolo tools; `tabnine mcp list` shows the connection state.
Setting `trust` to true auto-approves tools in trusted workspaces — leave it
out to approve each call yourself. The server does not listen on a port.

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

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/tabnine/smoke.mjs
```

The smoke test is offline: it validates the sample config shape, starts the
workspace `@knolo/mcp` stdio server against the pinned
[`examples/glama`](../glama) image, checks `initialize`, `tools/list`,
`knolo_status`, `knolo_search` with a receipt, and confirms a missing config
fails closed.

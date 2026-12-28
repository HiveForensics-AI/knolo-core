# Roo Code

MCP server config for [Roo Code](https://roocode.com), the open-source AI
coding agent for VS Code. The server runs over stdio and does not need an API
key. The host owns the model.

## Configuration

Roo Code reads MCP server definitions from `~/.roo/mcp_settings.json` (global)
or `.roo/mcp_settings.json` (workspace). On Windows the global path is
`%USERPROFILE%\.roo\mcp_settings.json`. The sample is
[`mcp_settings.json`](mcp_settings.json):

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
      "disabled": false,
      "autostart": true,
      "alwaysAllow": [
        "knolo_search",
        "knolo_get",
        "knolo_verify",
        "knolo_status"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Roo Code uses. The
MCP servers tab in the Roo Code panel edits the same file and shows the
connection state. `alwaysAllow` lists the read-only Knolo tools so searches do
not need manual approval; remove it to approve each call yourself. The server
does not listen on a port.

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
node examples/roo-code/smoke.mjs
```

The smoke test is offline: it validates the sample config shape, starts the
workspace `@knolo/mcp` stdio server against the pinned
[`examples/glama`](../glama) image, checks `initialize`, `tools/list`,
`knolo_status`, `knolo_search` with a receipt, and confirms a missing config
fails closed.

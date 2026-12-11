# Roo Code

Roo Code can launch the published Knolo MCP server over stdio via project
`.roo/mcp.json`. The example is
[`examples/roo/.roo/mcp.json`](../../examples/roo/.roo/mcp.json). Knolo does
not call a model and does not read an API key. The host owns the model.

Put the `mcpServers.knolo` entry in your project `.roo/mcp.json` (or global
Roo Code MCP settings). Replace `/absolute/knolo-mcp.json` with the absolute
path of a Knolo MCP config that points at a pinned local Knowledge Image. A
missing or invalid config fails closed. `npx` and Node must be on the PATH Roo
Code uses. `@knolo/mcp@0.2.4` is the npm release. The server does not listen
on a port. There is no remote URL.

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.4",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "disabled": false,
      "alwaysAllow": []
    }
  }
}
```

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. Each kept term is
a whole word. Unquoted stopwords and terms shorter than 3 characters are
dropped.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

The offline smoke test [`examples/roo/smoke.mjs`](../../examples/roo/smoke.mjs)
validates `.roo/mcp.json`, starts the workspace MCP server against the pinned
[`examples/glama/demo.v5`](../../examples/glama/demo.v5) fixture, lists the
four core tools, checks that a search writes a `qr_` receipt, and confirms a
missing config fails closed.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).

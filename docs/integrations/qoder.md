# Qoder

Qoder can launch the published Knolo MCP server over stdio. The example is [`examples/qoder/.mcp.json`](../../examples/qoder/.mcp.json). Knolo does not call a model and does not read an API key. The host owns the model.

Qoder reads MCP servers from a top-level `mcpServers` map. Put the example file at the project root as `.mcp.json`, or merge its `knolo` entry into `.qoder/settings.json` for a project-level setting, or into `~/.qoder/settings.json` to make the server available to every project. Project-level servers require approval in Qoder before first use. The Qoder IDE and the Qoder CLI read the same `mcpServers` shape.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or invalid config fails closed. `npx` and Node must be on the PATH Qoder uses. `@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port. There is no remote URL.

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
      ]
    }
  }
}
```

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

Continuous integration runs `examples/qoder/smoke.mjs`: it checks that the shipped `.mcp.json` pins the workspace `@knolo/mcp` version with an absolute `--config` path, builds a one-chunk fixture image, starts the server over stdio with a `qoder` client identity, lists the four core tools, and checks that a search returns a receipt naming the pinned state root. It does not install the Qoder app. Publishing the server to Qoder's MCP Square is a separate human step.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md). Qoder's own MCP configuration reference is at https://docs.qoder.com/cli/mcp-reference.

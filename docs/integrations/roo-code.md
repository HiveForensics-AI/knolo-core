# Roo Code

Roo Code can launch the published Knolo MCP server over stdio. The example is [`examples/roo/mcp_settings.json`](../../examples/roo/mcp_settings.json). Knolo does not call a model and does not read an API key. The host owns the model.

Open the Roo Code panel, choose the MCP Servers settings action, and merge that `mcpServers.knolo` entry into the `mcp_settings.json` it opens. The file lives in the VS Code global storage for the Roo Code extension. The same `mcpServers` shape also works in `.roo/mcp.json` in a project root. Roo Code restarts the server when the settings file changes.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or invalid config fails closed. `npx` and Node must be on the PATH Roo Code uses. `@knolo/mcp@0.2.4` is the npm release. The server does not listen on a port. There is no remote URL.

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"],
      "disabled": false
    }
  }
}
```

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

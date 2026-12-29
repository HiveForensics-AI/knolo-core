# VS Code and Copilot

VS Code and GitHub Copilot agent mode can launch the published Knolo MCP server over stdio. The example is [`examples/vscode/.vscode/mcp.json`](../../examples/vscode/.vscode/mcp.json). Knolo does not call a model and does not read an API key. The host owns the model.

Copy the example `.vscode` folder into a project root, or create `.vscode/mcp.json` with the same contents, then start the `knolo` entry from the editor action above it in VS Code. The same `servers` shape also works in the user-level `mcp.json` that the "MCP: Open User Configuration" command opens.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or invalid config fails closed. `npx` and Node must be on the PATH VS Code uses. `@knolo/mcp@0.2.4` is the npm release. The server does not listen on a port. There is no remote URL.

```json
{
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

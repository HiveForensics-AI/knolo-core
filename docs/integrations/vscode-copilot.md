# VS Code / GitHub Copilot

VS Code can launch the published Knolo MCP server over stdio for Copilot
agent mode. The example is
[`examples/vscode-copilot/.vscode/mcp.json`](../../examples/vscode-copilot/.vscode/mcp.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Copy the example into your workspace `.vscode/mcp.json`, or merge the
`servers.knolo` entry into an existing one:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "knolo-mcp-config",
      "description": "Absolute path to knolo-mcp.json (pinned Knowledge Image config)",
      "password": false
    }
  ],
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "${input:knolo-mcp-config}"]
    }
  }
}
```

The `${input:knolo-mcp-config}` variable makes VS Code prompt for the
absolute path of a Knolo MCP config that points at a pinned local Knowledge
Image, so no machine-specific path is committed. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` VS Code uses.
`@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port.
There is no remote URL.

To try it against the repository fixture image, copy
[`examples/vscode-copilot/knolo-mcp.example.json`](../../examples/vscode-copilot/knolo-mcp.example.json)
to `knolo-mcp.json`, replace the `/absolute/knolo-core` prefix with your
checkout path, and enter that file's absolute path at the prompt. The
fixture mount is pinned by `sha256` and `stateRoot` to
`examples/glama/demo.v5`.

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
node examples/vscode-copilot/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

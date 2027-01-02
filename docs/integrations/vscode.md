# VS Code and GitHub Copilot

Visual Studio Code and GitHub Copilot Chat agent mode can launch the published
Knolo MCP server over stdio. The example is
[`examples/vscode/mcp.json`](../../examples/vscode/mcp.json). Knolo does not
call a model and does not read an API key. The host owns the model.

VS Code reads workspace servers from `.vscode/mcp.json` under the `servers`
key. Copy the example there, or use **MCP: Add Server** and paste the same
entry:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "knoloConfigPath",
      "description": "Absolute path of knolo-mcp.json. A missing file fails closed.",
      "default": "${workspaceFolder}/knolo-mcp.json"
    }
  ],
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "${input:knoloConfigPath}"]
    }
  }
}
```

The `inputs` block declares the config path once. VS Code prompts for it the
first time it starts the server and substitutes the answer for
`${input:knoloConfigPath}`. Enter the absolute path of a Knolo MCP config that
points at a pinned local Knowledge Image. A missing, relative, or invalid path
fails closed. `npx` and Node 20+ must be on the `PATH` VS Code uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL. VS Code also supports `env` and HTTP `type` entries;
this local stdio example uses neither.

`.vscode/mcp.json` is a workspace file. This repository ignores `.vscode/`, so
the committed copy stays under
[`examples/vscode`](../../examples/vscode/README.md) and is copied into the
workspace that should reach the image. For a user-level server, put the same
`servers.knolo` entry under the `mcp` key in the VS Code `settings.json`.
Server ids are unique per file. **MCP: List Servers** shows `knolo` and its
state, and **MCP: Start Server** and **MCP: Stop Server** control it. The
extension host launches stdio servers it is allowed to run, so review the
entry before starting it.

In Copilot Chat agent mode the tools appear as `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. With a `kar` block in the Knolo config they
also include `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. The tool picker and the chat approval settings decide
when a tool runs. VS Code also exposes MCP tools as chat references such as
`#knolo_search`.

Pins, policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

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
node examples/vscode/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). VS Code MCP configuration
is documented at
https://code.visualstudio.com/docs/copilot/customization/mcp-servers.

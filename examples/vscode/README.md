# VS Code / GitHub Copilot + Knolo MCP

Mount a pinned Knolo Knowledge Image in VS Code so GitHub Copilot Chat (Agent mode) can search, retrieve, and verify cited knowledge over the Model Context Protocol (MCP).

## Quick start

1. Install VS Code with the GitHub Copilot Chat extension and sign in.
2. Pack and pin a Knowledge Image (see [`../../docs/pack.md`](../../docs/pack.md)), then write a `knolo-mcp.json` mount config at your workspace root (see [`../../docs/integrations/vscode.md`](../../docs/integrations/vscode.md)).
3. Copy [`.vscode/mcp.json`](.vscode/mcp.json) into your workspace's `.vscode/` folder. It uses VS Code's `servers` schema and resolves the mount config from `${workspaceFolder}/knolo-mcp.json`:

   ```json
   {
     "servers": {
       "knolo": {
         "type": "stdio",
         "command": "npx",
         "args": ["-y", "@knolo/mcp@0.2.6", "--config", "${workspaceFolder}/knolo-mcp.json"]
       }
     }
   }
   ```

4. Open `.vscode/mcp.json` and click **Start** above the `knolo` server (or run **MCP: List Servers** from the Command Palette), then open Copilot Chat in **Agent** mode and enable the Knolo tools.

## Tools

Copilot can then call the four read-only Knolo tools:

| Tool | Purpose |
| --- | --- |
| `knolo_search` | Search mounted knowledge by query |
| `knolo_get` | Fetch a full document by id, with digest |
| `knolo_verify` | Verify a citation against the pinned image |
| `knolo_status` | Report mounts, digests, and document counts |

The server fails closed: a missing `knolo-mcp.json` or a digest that does not match the pin stops startup instead of serving unverified knowledge.

## Offline smoke test

From a checkout of this repository, after building the workspace:

```sh
pnpm build
node examples/vscode/smoke.mjs
```

The smoke test needs no network: it validates this folder's `.vscode/mcp.json` against VS Code's `servers` schema, resolves `${workspaceFolder}`, mounts the bundled `examples/glama` demo image through the locally built MCP server, and drives `initialize`, `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify` over stdio. It also checks that a missing mount config and a wrong digest pin fail closed.

## License

Apache-2.0, same as the rest of this repository.

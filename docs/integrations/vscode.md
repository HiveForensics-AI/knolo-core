# VS Code / GitHub Copilot

Use Knolo from VS Code with GitHub Copilot Chat in Agent mode. Copilot calls the local Knolo MCP server over stdio, so answers can cite pinned, verifiable knowledge instead of relying on model memory alone.

A ready-to-copy example lives in [`../../examples/vscode/`](../../examples/vscode/).

## 1. Create the mount config

Pack and pin a Knowledge Image first (see [`../pack.md`](../pack.md)), then write `knolo-mcp.json` at your workspace root:

```json
{
  "images": [
    {
      "imageId": "my-knowledge",
      "path": "./knowledge/my-knowledge.v5",
      "expectedDigest": "sha256:<digest-from-pack>"
    }
  ],
  "required": ["my-knowledge"],
  "defaultImageId": "my-knowledge"
}
```

The server fails closed: if `knolo-mcp.json` is missing, or an image digest does not match `expectedDigest`, it refuses to start rather than serving unverified knowledge.

## 2. Add the VS Code MCP config

Create `.vscode/mcp.json` in the workspace. VS Code uses a top-level `servers` object (not `mcpServers`):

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

`${workspaceFolder}` is resolved by VS Code, so the same config works for every clone of the workspace. Pinning `@knolo/mcp@0.2.6` keeps the server version reproducible; bump it deliberately.

## 3. Start the server and use Copilot

1. Open `.vscode/mcp.json` and click **Start** above the `knolo` server, or run **MCP: List Servers** from the Command Palette and start `knolo`.
2. Open GitHub Copilot Chat, switch to **Agent** mode, and make sure the Knolo tools are enabled in the tools picker.
3. Ask a question that needs your mounted knowledge. Copilot can call:

| Tool | Purpose |
| --- | --- |
| `knolo_search` | Search mounted knowledge by query |
| `knolo_get` | Fetch a full document, with digest |
| `knolo_verify` | Verify citations against the pinned image |
| `knolo_status` | Report mounts, digests, and document counts |

All four tools are read-only.

## Offline smoke test

From a checkout of this repository:

```sh
pnpm build
node examples/vscode/smoke.mjs
```

The smoke test validates the example `.vscode/mcp.json` against VS Code's `servers` schema, resolves `${workspaceFolder}`, mounts the bundled `examples/glama` demo image through the locally built server, and drives `initialize`, `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify` over stdio. It also checks that a missing mount config and a wrong digest pin fail closed. No network access is required.

## License

Apache-2.0, same as the rest of this repository.

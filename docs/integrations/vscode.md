# VS Code / GitHub Copilot

Mount a pinned Knolo Knowledge Image in VS Code through the read-only `@knolo/mcp` stdio server, for use from Copilot Chat agent mode.

A ready-to-copy workspace config lives in [`examples/vscode/`](../../examples/vscode/).

## Config

VS Code reads workspace MCP servers from `.vscode/mcp.json`. Note the top-level key is `servers` (not `mcpServers`, which is the Windsurf/Cursor spelling), and each stdio server declares `"type": "stdio"`:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "knolo-mcp-config",
      "description": "Absolute path to your knolo-mcp.json mount config",
      "password": false
    }
  ],
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "${input:knolo-mcp-config}"]
    }
  }
}
```

The `inputs` prompt asks once for the absolute path to your `knolo-mcp.json` mount config, so the committed `mcp.json` contains no machine-specific path and no pin. Build the image, pin it, and write the mount config as described in [`examples/vscode/README.md`](../../examples/vscode/README.md).

## Start the server

Open `.vscode/mcp.json` in VS Code and click **Start** above the `knolo` server, or run **MCP: List Servers** from the Command Palette and start `knolo`. Then, in Copilot Chat agent mode, the read-only tools `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status` are available. Ask for `knolo_status` first to confirm the pinned mount, then search and cite the returned claim ids.

## Verify offline

```bash
npm ci
npm run build
node examples/vscode/smoke.mjs
```

The smoke test checks the shipped config shape and drives the local MCP server over stdio (`initialize`, `tools/list`, `knolo_status`, `knolo_search`) against a freshly built, pinned image. No network and no VS Code install are required.

## Troubleshooting

- **Server fails to start:** confirm the path you entered for the `knolo-mcp-config` input is the absolute path to `knolo-mcp.json`, and that every `path` and `pin` inside it matches the image on disk (`knolo pin <image>` re-prints the digest).
- **Tools missing in Copilot Chat:** make sure the server shows as running in **MCP: List Servers** and that you are in agent mode; restart the server after editing `mcp.json`.
- **Pin mismatch:** rebuilds change the digest. Re-run `knolo pin` and update the mount config instead of removing the pin.

# Knolo in VS Code / GitHub Copilot

Workspace MCP config for VS Code (with GitHub Copilot agent mode) that launches the published `@knolo/mcp@0.2.6` over stdio against a pinned local Knowledge Image. VS Code uses a `servers` map (not `mcpServers`) in `.vscode/mcp.json`, and this example uses a VS Code `inputs` prompt so no machine-specific path is committed.

## 1. Build and pin a pack

```bash
npm install -g @knolo/cli
mkdir -p knolo-notes
printf '# VS Code notes\n\nKnolo mounts pinned knowledge in VS Code over MCP.\n' > knolo-notes/vscode.md
knolo build ./knolo-notes --out ./vscode-notes.knolo --name vscode-notes
knolo pin ./vscode-notes.knolo
```

Note the `sha256:` pin printed by `knolo pin`.

## 2. Write the mount config

Create `knolo-mcp.json` next to the image (absolute paths; replace the digest with your pin):

```json
{
  "mounts": [
    {
      "id": "vscode-notes",
      "path": "/absolute/path/to/vscode-notes.knolo",
      "pin": "sha256:REPLACE_WITH_PIN_FROM_KNOLO_PIN"
    }
  ]
}
```

## 3. Use it in VS Code

Copy `.vscode/mcp.json` from this directory into your workspace `.vscode/` folder, then open it in VS Code and click **Start** above the `knolo` server (or run **MCP: List Servers** from the Command Palette). VS Code prompts once for the absolute path to `knolo-mcp.json` (the `knolo-mcp-config` input) and starts:

```bash
npx -y @knolo/mcp@0.2.6 --config <your knolo-mcp.json>
```

In Copilot Chat agent mode, ask it to use `knolo_status`, then `knolo_search` for `VS Code MCP`, and cite the returned claim ids. The server is read-only: `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Prefer a hard-coded path? Replace `${input:knolo-mcp-config}` with the absolute path to `knolo-mcp.json` and delete the `inputs` block. Do not commit a real pin or a private pack path to a shared repo unless the pack is public.

## Offline smoke test

From a knolo-core checkout (no network, no VS Code required):

```bash
npm ci
npm run build
node examples/vscode/smoke.mjs
```

The smoke test validates the shipped `.vscode/mcp.json` shape (VS Code `servers` map, `type: "stdio"`, pinned `@knolo/mcp@0.2.6`, and a defined `inputs` entry for the config path), builds a tiny image with `@knolo/core`, starts the local `packages/mcp/dist/index.js` over stdio, and checks `initialize`, `tools/list`, `knolo_status`, and `knolo_search`.

See also [`docs/integrations/vscode.md`](../../docs/integrations/vscode.md).

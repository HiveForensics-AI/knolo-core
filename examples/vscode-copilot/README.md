# vscode-copilot

MCP server config for VS Code with GitHub Copilot agent mode. The server
runs over stdio and does not need an API key.

## Configuration

`.vscode/mcp.json`:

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

VS Code prompts for the config path the first time the server starts, so no
machine-specific path is committed. `npx` and Node 20+ must be on the PATH
VS Code uses.

## Fixture image

`knolo-mcp.example.json` mounts the repository fixture image
(`examples/glama/demo.v5`) pinned by digest. Copy it to `knolo-mcp.json`,
replace the `/absolute/knolo-core` prefix with your checkout path, and enter
that file's absolute path at the VS Code prompt. For your own Knowledge
Image, replace the mount `path`, `sha256`, `stateRoot`, and `policyPath`
with your pinned values.

## Install

Copy `.vscode/mcp.json` into your workspace `.vscode/` directory (or merge
the `servers.knolo` entry into an existing `mcp.json`). Start the server
from the editor action in `mcp.json` or from **MCP: List Servers** in the
Command Palette, then use the tools in Copilot Chat agent mode.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/vscode-copilot/smoke.mjs
```

The smoke test validates `.vscode/mcp.json` and the fixture config, runs
the workspace MCP server against the pinned `examples/glama` image, checks
the MCP handshake and a `knolo_search` receipt, and confirms a missing
config fails closed. Pass `--offline` to validate the config files only.

## Related

- [VS Code / GitHub Copilot integration](../../docs/integrations/vscode-copilot.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

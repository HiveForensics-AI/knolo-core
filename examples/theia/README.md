# Eclipse Theia AI

This sample configures Knolo's read-only MCP server for [Eclipse Theia AI](https://theia-ide.org/). It uses local stdio; it does not need a remote endpoint or an API key.

## Configure

Theia AI reads MCP servers from the `ai-features.mcp.mcpServers` preference map. Use the Preferences UI's **MCP Servers Configuration** entry (when `@theia/mcp-ui` is installed), or copy [`mcp.json`](mcp.json) into the Theia settings JSON. The sample registers `knolo` with `autostart: true`.

Replace `/absolute/knolo-mcp.json` with the absolute path to a config file that points to your pinned local Knowledge Image. Keep image pins, policy, and audit paths in that file; tool arguments cannot override them. Treat project settings as executable configuration and review them before enabling a workspace.

Theia prompt templates invoke MCP tools as `~{mcp_<server>_<tool>}`. For example, use `~{mcp_knolo_knolo_search}` to call `knolo_search` on the `knolo` server; check the discovered tool schema for its required arguments. It exposes search, get, verify, and status (plus KAR/Cortex tools when configured). The server is read-only and does not listen on a port.

## Offline smoke test

From the repository root after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/theia/smoke.mjs
```

The smoke validates the settings shape, runs initialize, `tools/list`, `knolo_status`, and `knolo_search` against the pinned `examples/glama` image over stdio, checks that a `qr_` receipt is written, and verifies that a missing config fails closed. It does not launch Theia or make network calls.

A receipt is an integrity check. It does not mean a claim is proven.

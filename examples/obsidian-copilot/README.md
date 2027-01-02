# Obsidian Copilot / MCP

MCP stdio server configuration for [Obsidian](https://obsidian.md/) MCP-enabled assistant plugins (such as Obsidian Copilot MCP / Smart MCP hosts). Lets your local PKM assistant query pinned, read-only Knolo Knowledge Images alongside vault notes with cryptographic audit receipts and zero hosted vector databases.

## Configuration

Add the Knolo server entry from [`mcp_config.json`](mcp_config.json) to your Obsidian MCP plugin's stdio server configuration:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your `knolo-mcp.json`. A missing or relative config path fails closed before serving requests. Keep `knolo-mcp.json` pointing only at pinned, exported Knowledge Images — never mount raw private vault directories without an explicit policy.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/obsidian-copilot/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, exercises `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search` over stdio, checks that a `qr_` audit receipt matching the image pin is written to `auditDir`, and confirms a missing config fails closed.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Obsidian Copilot integration](../../docs/integrations/obsidian-copilot.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0

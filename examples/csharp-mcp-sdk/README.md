# Official C# MCP SDK

Stdio MCP client integration for the [Official C# MCP SDK (`ModelContextProtocol`)](https://github.com/modelcontextprotocol/csharp-sdk) connecting .NET agents to a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6`.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`KnoloMcpClient.cs`](KnoloMcpClient.cs) — C# `StdioClientTransport` + `McpClientFactory.CreateAsync` sample enforcing a rooted config path and querying `knolo_search`
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, C# client contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned `qr_` audit receipt, and fail-closed startup on missing config

## Configuration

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

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/csharp-mcp-sdk/smoke.mjs
```

No .NET SDK download or network call is required to run `smoke.mjs`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Official C# MCP SDK integration](../../docs/integrations/csharp-mcp-sdk.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0

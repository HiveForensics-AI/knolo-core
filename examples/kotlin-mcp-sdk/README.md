# Official Kotlin MCP SDK

Stdio MCP client integration for the [Official Kotlin MCP SDK](https://github.com/modelcontextprotocol/kotlin-sdk) launching `@knolo/mcp@0.2.6` against a pinned local Knowledge Image.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`KnoloMcpClient.kt`](KnoloMcpClient.kt) — Kotlin `StdioClientTransport` sample enforcing an absolute config path and invoking `knolo_search`
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, Kotlin client contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned `qr_` audit receipt, and fail-closed startup on missing config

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
node examples/kotlin-mcp-sdk/smoke.mjs
```

Runs completely offline with no JVM/Gradle network calls required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Official Kotlin MCP SDK integration](../../docs/integrations/kotlin-mcp-sdk.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0

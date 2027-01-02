# Elixir Hermes/Anubis MCP

OTP-friendly stdio MCP integration for Elixir MCP clients ([Hermes MCP](https://github.com/cloudwalk/hermes-mcp) / Anubis MCP) launching `@knolo/mcp@0.2.6` against a pinned local Knowledge Image.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo_mcp_client.ex`](knolo_mcp_client.ex) — Elixir module building a fail-closed `:stdio` transport spec and `knolo_search` tool payload
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, Elixir module contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned `qr_` audit receipt, and fail-closed startup on missing config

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
node examples/elixir-mcp/smoke.mjs
```

Runs completely offline with no Erlang/Elixir network calls required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Elixir Hermes/Anubis MCP integration](../../docs/integrations/elixir-mcp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0

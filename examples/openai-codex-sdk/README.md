# OpenAI Codex SDK (@openai/codex-sdk)

MCP stdio configuration and TypeScript SDK example for
[`@openai/codex-sdk`](https://developers.openai.com/codex/sdk) using
`@knolo/mcp@0.2.7`. Knolo does not call a model and does not read
`OPENAI_API_KEY`. Codex owns the model and credentials.

## Configuration

1. Add the `[mcp_servers.knolo]` block from
   [`codex-config.toml`](codex-config.toml) to `~/.codex/config.toml`:

```toml
[mcp_servers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
enabled = true
```

[`mcp-config.json`](mcp-config.json) provides the equivalent JSON
`mcpServers.knolo` block.

2. Use [`codex-thread.ts`](codex-thread.ts) from your TypeScript application
   to start a `Codex` thread once `~/.codex/config.toml` points at your
   pinned `knolo-mcp.json`.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` used by Codex. The
server does not listen on a port.

## Smoke Test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/openai-codex-sdk/smoke.mjs
```

`smoke.mjs` validates `mcp-config.json`, `codex-config.toml`, and
`codex-thread.ts`, confirms fail-closed checks on missing config, relative
`--config`, tampered `sha256` pin, tampered image bytes, and unwritable
`auditDir` (`AUDIT_UNAVAILABLE` with zero hits), and drives workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) over stdio
against [`examples/glama`](../glama/README.md). It does not call `npx`, does
not require `OPENAI_API_KEY`, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [OpenAI Codex SDK integration](../../docs/integrations/openai-codex-sdk.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

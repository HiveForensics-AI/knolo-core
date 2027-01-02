# Langfuse

MCP stdio configuration and trace-observation helper for logging pinned Knolo
evidence calls in [Langfuse](https://langfuse.com/docs) (via `@langfuse/otel`
`LangfuseSpanProcessor` or direct `TOOL` observations) using `@knolo/mcp@0.2.7`.
Knolo does not call a model and does not read `LANGFUSE_SECRET_KEY` or any LLM
API key. Your application owns tracing export and the model.

## Configuration

[`mcp-config.json`](mcp-config.json) pins the stdio server command:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

[`trace-span.mjs`](trace-span.mjs) exports `buildKnoloToolObservation` to
build a Langfuse `TOOL` observation and OpenTelemetry span attribute map
recording `knolo.image_id`, `knolo.object_id`, `knolo.state_root`,
`knolo.receipt_id`, and `knolo.record_digest` for every grounded retrieval step.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the host `PATH`. The server does
not listen on a port.

## Smoke Test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/langfuse/smoke.mjs
```

`smoke.mjs` validates `mcp-config.json` and `trace-span.mjs` (including `-0`
`durationMs`, `new Date()`, inherited prototype, and revoked Proxy rejection),
confirms fail-closed checks on missing config, relative `--config`, tampered
`sha256` pin, tampered image bytes, and unwritable `auditDir`
(`AUDIT_UNAVAILABLE` with zero hits), and drives workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) over stdio
against [`examples/glama`](../glama/README.md). It does not call `npx`, does
not contact Langfuse Cloud, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Langfuse integration](../../docs/integrations/langfuse.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

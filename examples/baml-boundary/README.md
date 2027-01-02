# BAML (BoundaryML)

Typed function schema and evidence adapter for [BAML (BoundaryML)](https://docs.boundaryml.com/) backed by pinned local Knolo Knowledge Images over `@knolo/mcp@0.2.6` stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo_evidence.baml`](knolo_evidence.baml) — typed BAML classes (`KnoloEvidenceChunk`, `KnoloGroundedDecision`) and `SynthesizeKnoloEvidence` prompt function requiring exact `qr_` receipt provenance
- [`knolo-baml-adapter.mjs`](knolo-baml-adapter.mjs) — ESM adapter formatting MCP search results into `KnoloEvidenceChunk[]` payloads
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating the config, BAML schema, ESM adapter, live `@knolo/mcp` stdio calls, pinned receipt match, and fail-closed startup on missing config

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
node examples/baml-boundary/smoke.mjs
```

Runs completely offline with zero network calls or model tokens.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [BAML (BoundaryML) integration](../../docs/integrations/baml-boundary.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0

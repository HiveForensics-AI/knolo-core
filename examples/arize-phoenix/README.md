# Arize Phoenix

[Arize Phoenix](https://github.com/Arize-ai/phoenix) traces LLM and retrieval
pipelines using OpenTelemetry and OpenInference conventions. This example wires
`@knolo/mcp@0.2.7` over stdio and maps each verified `knolo_search` response
into an OpenInference `RETRIEVER` span carrying `knolo.receipt_id`,
`knolo.state_root`, `knolo.object_id`, and `retrieval.documents`. Knolo does
not call a model, does not open a listening port, and does not read API keys.

## Files

- [`mcp-config.json`](mcp-config.json) - Stdio MCP configuration pinning
  `@knolo/mcp@0.2.7` and documenting the OpenInference Phoenix span attributes.
- [`span-mapper.mjs`](span-mapper.mjs) - Zero-dependency helper
  (`buildPhoenixRetrieverSpan`) converting a verified `knolo_search` payload
  into a deterministic OpenInference `RETRIEVER` span object.
- [`smoke.mjs`](smoke.mjs) - Offline Node.js (`node:test`) smoke test verifying
  the config, `span-mapper.mjs` edge cases, live local stdio MCP calls, and
  fail-closed tamper/audit checks.

## Setup with Arize Phoenix

1. Prepare a `knolo-mcp.json` whose image, policy, and audit directory paths
   are all absolute.
2. Launch `@knolo/mcp@0.2.7` from your MCP host using
   [`mcp-config.json`](mcp-config.json) after replacing
   `/absolute/knolo-mcp.json` with your absolute config path.
3. Pass the structured response of `knolo_search` to
   `buildPhoenixRetrieverSpan(searchBody, { query })` and emit the resulting
   attributes to your Arize Phoenix OTLP collector (for example,
   `http://127.0.0.1:6006/v1/traces`).

## Tools and receipts

Without a `kar` block, the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to `auditDir` before
returning hits. A receipt is an integrity check; it does not mean a claim is
proven. A policy denial returns `ACCESS_DENIED`. An unwritable `auditDir`
returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root
mismatch exits with `IMAGE_INVALID` before accepting MCP connections.

## Offline smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/arize-phoenix/smoke.mjs
```

`smoke.mjs` runs strictly offline with zero network calls and zero live model
calls (`modelCalled: false`) against the pinned
[`examples/glama`](../glama/README.md) Knowledge Image.

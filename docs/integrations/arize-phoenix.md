# Arize Phoenix

Arize Phoenix records OpenTelemetry and OpenInference traces for retrieval and
agent workflows. You can trace Knolo's pinned retrieval by launching
`@knolo/mcp@0.2.7` over stdio and mapping `knolo_search` outputs into
OpenInference `RETRIEVER` spans that retain `knolo.receipt_id`,
`knolo.state_root`, and `knolo.object_id`. The runnable example lives in
[`examples/arize-phoenix`](../../examples/arize-phoenix/README.md), with stdio
and attribute mappings in
[`examples/arize-phoenix/mcp-config.json`](../../examples/arize-phoenix/mcp-config.json)
and the zero-dependency span mapper in
[`examples/arize-phoenix/span-mapper.mjs`](../../examples/arize-phoenix/span-mapper.mjs).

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

Knolo does not call a model, does not read an API key, and does not send traces
over the network itself. The host application exports the mapped OpenInference
span attributes to Arize Phoenix. Pins, policy, and the audit directory remain
in `knolo-mcp.json`. A missing or relative `--config` path fails closed, and a
hash, state-root, or policy-root mismatch exits with `IMAGE_INVALID`.

## Tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning
hits. Recording `knolo.receipt_id` and `knolo.state_root` on the Phoenix
`RETRIEVER` span lets evaluators correlate each trace back to the local audit
receipt and pinned image digest.

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. A
policy denial returns `ACCESS_DENIED`. An unwritable `auditDir` returns
`AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/arize-phoenix/smoke.mjs
```

The smoke test validates `mcp-config.json`, exercises adversarial inputs
against `span-mapper.mjs`, runs a local stdio MCP session against the pinned
`examples/glama` Knowledge Image, maps the live `knolo_search` result into an
OpenInference `RETRIEVER` span, and proves fail-closed rejection on missing
config, relative config, tampered `sha256`, tampered `stateRoot`, tampered
image bytes, and unwritable `auditDir`.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

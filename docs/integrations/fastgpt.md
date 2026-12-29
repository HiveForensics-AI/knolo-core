# FastGPT

FastGPT workflows can attach Knolo's read-only pinned Knowledge Image tools via
`@knolo/mcp@0.2.7`. The example lives in
[`examples/fastgpt`](../../examples/fastgpt/README.md). Knolo does not call a
model, does not read an API key, and does not open a network port. Workflow
execution and model calls belong to the FastGPT host.

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.7` is the npm release. A mount without a `kar` block exposes
`knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a
`kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Image pins, access policy, and the audit directory stay
in `knolo-mcp.json`. Tool arguments cannot set caller identity.

Knolo's server speaks stdio only. This repository does not open a port, does
not ship an HTTP/SSE proxy, and does not ship a container. Replace
`/absolute/path/to/knolo-mcp.json` in `examples/fastgpt/mcp-config.json` with
the absolute path to your local Knolo MCP configuration.

## Verification and receipts

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) into
`auditDir` before returning hits.
A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the image bytes, state root, policy root, and replayed query
result. A missing or relative `--config`, tampered image bytes, pin mismatch, or
unwritable `auditDir` (`AUDIT_UNAVAILABLE`) fails closed and returns no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node --test examples/fastgpt/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

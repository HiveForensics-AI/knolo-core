# Braintrust

Hosts using [Braintrust](https://www.braintrust.dev/) (`braintrust@4.4.0`) for
LLM tracing (`initLogger`, `traced`, `wrapTraced`) and evaluations can launch
`@knolo/mcp@0.2.7` over stdio and log verifiable Knolo retrieval provenance on
each tool span. The example is
[`examples/braintrust`](../../examples/braintrust/README.md) with
[`examples/braintrust/mcp-config.json`](../../examples/braintrust/mcp-config.json)
and
[`examples/braintrust/trace-adapter.mjs`](../../examples/braintrust/trace-adapter.mjs).
Knolo does not call a model and does not read `BRAINTRUST_API_KEY`. The host
owns Braintrust logging and model calls.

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

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative config path
fails closed. `@knolo/mcp@0.2.7` is the npm release. The server speaks stdio
only, does not listen on a port, and has no remote URL.

## Tracing Knolo retrieval spans and scoring receipt integrity

Inside a host `traced(...)` callback, `buildBraintrustRetrievalSpan` maps real
`knolo_search` and `knolo_verify` outputs into a structured span record
carrying `receiptId`, `objectId`, `stateRoot`, and `verified`. Offline or
online Braintrust evals can run `scoreKnoloReceiptGrounding` to confirm that a
retrieval trace recorded a valid `qr_` receipt, a `sha256-` `stateRoot`, and a
verified mount.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A tampered
`sha256`, tampered `stateRoot`, or modified image file fails closed with
`IMAGE_INVALID`.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/braintrust/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Braintrust SDK
documentation is at https://www.braintrust.dev/docs.

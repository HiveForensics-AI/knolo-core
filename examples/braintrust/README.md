# Braintrust

MCP stdio configuration, retrieval span builder, and receipt-integrity scorer
for [Braintrust](https://www.braintrust.dev/) (`braintrust@4.4.0`).
`@knolo/mcp@0.2.7` runs over stdio against a pinned local Knowledge Image and
does not call a model or read `BRAINTRUST_API_KEY`. The host owns Braintrust
logging (`initLogger` / `traced`) and model runs.

## Configuration

Attach `@knolo/mcp@0.2.7` using [`mcp-config.json`](mcp-config.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned
`knolo-mcp.json`. A missing or relative path fails closed. Use
`buildBraintrustRetrievalSpan` and `scoreKnoloReceiptGrounding` in
[`trace-adapter.mjs`](trace-adapter.mjs) inside your host's `traced(...)` span
or Braintrust eval scorer to record `qr_` receipt IDs, `stateRoot` digests, and
`knolo_verify` status on each retrieval step.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/braintrust/smoke.mjs
```

`smoke.mjs` runs completely offline with zero `BRAINTRUST_API_KEY` or network
calls: it validates `mcp-config.json` and `trace-adapter.mjs`, mounts the
pinned demo image in [`examples/glama`](../glama/README.md) over stdio, builds
and scores a Braintrust retrieval span from real `knolo_search` and
`knolo_verify` responses, checks `knolo_get` and on-disk `qr_` receipt
creation, and confirms fail-closed rejection on missing/relative config,
unwritable `auditDir` (`AUDIT_UNAVAILABLE`), tampered `sha256`, tampered
`stateRoot`, and tampered image bytes (`IMAGE_INVALID`).

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Braintrust integration](../../docs/integrations/braintrust.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0

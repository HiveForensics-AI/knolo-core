# RAGFlow

One stdio command reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5`. The Knolo server is stdio only and does not listen on a port. The host owns the model. This example does not call a model, does not read an API key, and does not start RAGFlow.

RAGFlow's built-in MCP client (**User settings -> MCP**) registers external MCP servers over `streamable-http` or `sse` (`server_type`, `url`, and optional `Authorization` bearer header). RAGFlow does not spawn local `stdio` MCP subprocesses directly.

- [`mcp.json`](mcp.json) records the pinned stdio command (`npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json`) for a host or local stdio-to-Streamable-HTTP bridge.
- [`ragflow-mcp-server.json`](ragflow-mcp-server.json) records the RAGFlow MCP registration shape (`streamable-http`, loopback URL, bearer auth header) when a user exposes the stdio command through a local loopback bridge on their own host.

This repository does not open a port, does not add a proxy or HTTP server, and does not install RAGFlow.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, after building `@knolo/core`, `@knolo/tools`, and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/ragflow/smoke.mjs
```

`smoke.mjs` runs completely offline with zero live model calls and zero network requests:

1. Validates both [`mcp.json`](mcp.json) (pinned `@knolo/mcp@0.2.5` + absolute `--config` path) and [`ragflow-mcp-server.json`](ragflow-mcp-server.json) (`streamable-http`, loopback URL, bearer auth header placeholder).
2. Confirms `@knolo/mcp` fails closed on a missing config file before accepting a connection.
3. Launches the workspace `@knolo/mcp` server over stdio against the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json` and `auditDir`.
4. Runs `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get` over stdio, verifying the returned `qr_` receipt file in `auditDir`.
5. Runs the portable receipt workflow via `@knolo/cli`:
   - `knolo receipt export --redact`
   - `knolo receipt verify`
   - `knolo receipt cite` (`knolo-verified-answer-v1`)
   - Tamper rejection test (flips 1 byte of the image copy and asserts `knolo receipt verify` fails closed with non-zero exit).

## Related

- [RAGFlow integration](../../docs/integrations/ragflow.md)
- [Portable receipt bundle](../../docs/guides/receipt-bundle.md)
- [Verified answer](../../docs/guides/verified-answer.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0

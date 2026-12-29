# Coze Studio

[Coze Studio](https://github.com/coze-dev/coze-studio) can invoke a pinned
Knolo V5 Knowledge Image through `@knolo/mcp@0.2.7` over stdio. The Knolo MCP
server does not listen on a network port, does not call a model, and does not
read any model API key. Coze Studio owns the model and workflow orchestration.

## Files

- [`mcp-server.json`](mcp-server.json) - Stdio MCP server definition pinning
  `@knolo/mcp@0.2.7` with an absolute `--config` path placeholder.
- [`workflow-plugin.json`](workflow-plugin.json) - Coze Studio MCP workflow
  plugin descriptor binding the four Knolo tools with blank model credentials
  and the receipt integrity prompt.
- [`smoke.mjs`](smoke.mjs) - Offline Node.js (`node:test`) smoke test with zero
  network calls and zero live LLM usage.

## Setup in Coze Studio

1. Create a `knolo-mcp.json` whose image, policy, and audit directory paths are
   all absolute.
2. Register the stdio MCP plugin in Coze Studio using
   [`mcp-server.json`](mcp-server.json) and replace `/absolute/knolo-mcp.json`
   with your absolute config path. A missing or relative path fails closed
   before the MCP session starts.
3. Attach the registered `knolo` tools (`knolo_search`, `knolo_get`,
   `knolo_verify`, `knolo_status`) to your Coze Studio agent or workflow node,
   using [`workflow-plugin.json`](workflow-plugin.json) as a reference.
4. Configure your own model provider inside Coze Studio.

`npx` and Node 20+ must be available on the `PATH` used by the Coze Studio
runtime container or host.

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
node examples/coze-studio/smoke.mjs
```

`smoke.mjs` validates `mcp-server.json` and `workflow-plugin.json`, proves
fail-closed behavior on missing config, relative config, tampered `sha256`,
tampered `stateRoot`, tampered `.v5` bytes, and unwritable `auditDir`, and runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`
(with on-disk `qr_` receipt check), and `knolo_get` against the pinned
[`examples/glama`](../glama/README.md) Knowledge Image.

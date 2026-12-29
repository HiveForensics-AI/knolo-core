# Flowise

Flowise can launch the published Knolo MCP server over stdio from its
**Custom MCP** tool node. The example is
[`examples/flowise`](../../examples/flowise/README.md), with an importable
chatflow in [`examples/flowise/flow.json`](../../examples/flowise/flow.json)
and a standalone stdio config in
[`examples/flowise/mcp-server.json`](../../examples/flowise/mcp-server.json).
Knolo does not call a model and does not read an API key. Flowise owns the
model configuration.

## Custom MCP configuration

In Flowise, add a **Custom MCP** node (or import `examples/flowise/flow.json`),
paste the JSON below into **MCP Server Config**, replace
`/absolute/knolo-mcp.json` with your absolute Knolo MCP config path, and click
**Refresh Available Actions**:

```json
{
  "command": "npx",
  "args": [
    "-y",
    "@knolo/mcp@0.2.7",
    "--config",
    "/absolute/knolo-mcp.json"
  ]
}
```

`@knolo/mcp@0.2.7` is the npm release. The server speaks stdio only and does
not listen on a port. `npx` and Node 20+ must be available on the host or
inside the Flowise container image.

Pins, policy, and `auditDir` stay in `knolo-mcp.json`. Tool arguments cannot
change the caller, image, or policy. A missing or relative `--config` path
fails closed. A hash, state-root, or policy-root mismatch exits with
`IMAGE_INVALID` before the MCP connection starts.

## Tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning
hits. Each hit carries an `objectId` and the image `stateRoot`. Call
`knolo_get` with that `imageId`, `objectId`, and `stateRoot` to inspect the
authorized passage.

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
node examples/flowise/smoke.mjs
```

The smoke test validates `flow.json` and `mcp-server.json`, runs the workspace
MCP server against the pinned `examples/glama` image, verifies `knolo_status`,
`knolo_verify`, `knolo_search` (including `qr_` receipt creation), and
`knolo_get`, and proves fail-closed rejection on missing config, relative
config, tampered `sha256` pin, tampered image bytes, and unwritable `auditDir`.
It does not contact the network or call a model.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).

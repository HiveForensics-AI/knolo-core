# Flowise

One [Flowise](https://docs.flowiseai.com) chatflow reads a pinned Knolo V5
Knowledge Image through `@knolo/mcp@0.2.7` over stdio. The server does not
listen on a port, does not call a model, and does not read an API key. The
host configures and owns the model in Flowise.

## Files

- [`flow.json`](flow.json) - Importable Flowise chatflow wiring a **Custom MCP**
  node (`customMCP_0`) to a **Tool Agent** node (`toolAgent_0`). The chat model
  and credentials stay blank.
- [`mcp-server.json`](mcp-server.json) - Copy-pasteable JSON for the Custom MCP
  node's **MCP Server Config** field.
- [`smoke.mjs`](smoke.mjs) - Offline Node.js smoke test (no live LLM, no
  network, no `npx` download).

## Setup in Flowise

1. Prepare a `knolo-mcp.json` whose image, policy, and audit paths are all
   absolute.
2. Import [`flow.json`](flow.json) in Flowise, or add a **Custom MCP** node and
   paste [`mcp-server.json`](mcp-server.json) into **MCP Server Config**:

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

3. Replace `/absolute/knolo-mcp.json` with your absolute config path. A missing
   or relative path fails closed before the MCP session starts.
4. Click **Refresh Available Actions** and select the Knolo tools
   (`knolo_search`, `knolo_get`, `knolo_verify`, `knolo_status`).
5. Connect your own chat model to the **Tool Agent** node inside Flowise.

`npx` and Node 20+ must be on the `PATH` Flowise uses (including inside the
Flowise container if self-hosted with Docker). Keep Flowise stdio security
controls (`CUSTOM_MCP_SECURITY_CHECKS` and workspace access controls) enabled,
and never import untrusted chatflows that run arbitrary local commands.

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
node examples/flowise/smoke.mjs
```

`smoke.mjs` validates `flow.json` and `mcp-server.json`, checks fail-closed
rejection on missing config, relative config, tampered `sha256` pin, tampered
`.v5` bytes, and unwritable `auditDir`, and drives `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get` over stdio
against the pinned [`examples/glama`](../glama/README.md) Knowledge Image.

## Related

- [Flowise integration](../../docs/integrations/flowise.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0

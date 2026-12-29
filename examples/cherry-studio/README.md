# Cherry Studio

MCP server configuration and MCPB manifest template for
[Cherry Studio](https://github.com/CherryHQ/cherry-studio). `@knolo/mcp@0.2.7`
runs over stdio and does not call a model or read an API key. Cherry Studio
owns the model and Agent bindings.

## Import from JSON

1. Open **Settings -> MCP Servers** in Cherry Studio.
2. Click **+ Add** and select **Import from JSON**.
3. Paste [`mcp-servers.json`](mcp-servers.json):

```json
{
  "mcpServers": {
    "knolo": {
      "isActive": true,
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

4. Replace `/absolute/knolo-mcp.json` with the absolute path to your local
   `knolo-mcp.json` pointing at a pinned Knowledge Image. A missing or relative
   path fails closed.
5. Save, toggle the server active, and bind `knolo` to your Agent in the Agent
   workspace MCP settings.

`npx` and Node 20+ must be on the `PATH` Cherry Studio uses. The server does
not listen on a port.

## MCPB manifest template and marketplace notes

[`mcpb-manifest.json`](mcpb-manifest.json) provides a manifest template pinned
to `0.2.7` (checked for parity with `packages/mcp/package.json` by `smoke.mjs`)
that declares the `knolo_mcp_config` file setting and passes it via both
`--config` and `KNOLO_MCP_CONFIG`. Submitting a packaged `.mcpb` bundle or
listing entry to Cherry Studio marketplaces is a manual step for a human
maintainer and is not automated here.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/cherry-studio/smoke.mjs
```

`smoke.mjs` validates `mcp-servers.json` and `mcpb-manifest.json` (including
version parity with `packages/mcp/package.json`), mounts the pinned demo image
in [`examples/glama`](../glama/README.md) over stdio via both `--config` and
`KNOLO_MCP_CONFIG`, verifies `initialize`, `tools/list`, `knolo_status`,
`knolo_search`, `knolo_get`, `knolo_verify`, and `qr_` receipt creation, and
confirms fail-closed rejection on unset/missing/relative config, unwritable
`auditDir` (`AUDIT_UNAVAILABLE`), tampered `sha256`, tampered `stateRoot`, and
tampered image bytes (`IMAGE_INVALID`). It does not call `npx` or contact the
network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Cherry Studio integration](../../docs/integrations/cherry-studio.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0

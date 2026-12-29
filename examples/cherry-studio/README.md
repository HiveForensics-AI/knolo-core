# Cherry Studio

MCP server config for [Cherry Studio](https://www.cherry-ai.com). The server runs over stdio and does not need an API key.

## Configuration

Cherry Studio manages MCP servers in the app under **Settings → MCP → MCP Servers**. Use **Add → Import from JSON** and import [`mcp-servers.json`](mcp-servers.json), or use **Add → Quick Create** with type `stdio`, command `npx`, and arguments `-y`, `@knolo/mcp@0.2.5`, `--config`, `/absolute/knolo-mcp.json` (one argument per line).

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP config pointing at a pinned local Knowledge Image. A missing or relative path fails closed. `npx` and Node 20+ must be on the `PATH` Cherry Studio uses. The server does not listen on a port.

Enable the server, wait for its status to turn healthy, then bind it to the Agent that should use it (**Work → Agent menu → Edit → MCP**); servers are not bound automatically. Note that Cherry Studio's **Export as JSON** preserves stored credentials in env/headers/args without masking — this entry carries no credentials, and the Knolo config it points at should stay local.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cherry-studio/smoke.mjs
```

`smoke.mjs` validates `mcp-servers.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms that a missing config fails closed. It does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Cherry Studio integration](../../docs/integrations/cherry-studio.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

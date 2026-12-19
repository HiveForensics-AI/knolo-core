# Augment Code (Auggie CLI)

MCP server config for [Augment Code](https://www.augmentcode.com) and its
`auggie` CLI. The server runs over stdio, keeps all verification local, and
does not need an API key.

## Configuration

Augment Code reads persistent MCP server definitions from
`~/.augment/settings.json` (on Windows: `%USERPROFILE%\.augment\settings.json`),
or per session via `auggie --mcp-config`. The sample is
[`settings.json`](settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Or pass it directly for a single CLI session:

```bash
auggie --mcp-config /absolute/settings.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing config, relative
path, or mismatched SHA-256 pin fails closed before serving. `npx` and
Node 20+ must be on the `PATH` Augment uses. The server does not listen on a
port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/augment/smoke.mjs
```

`smoke.mjs` validates `settings.json`, confirms a missing config and a tampered
SHA-256 pin both fail closed before serving, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and
`knolo_get` over stdio, and verifies a `qr_` receipt is written to `auditDir`.
It does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Augment Code integration](../../docs/integrations/augment.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

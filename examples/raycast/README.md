# Raycast

MCP server config for [Raycast](https://www.raycast.com) AI commands and Quick AI.
The server runs locally over stdio and does not need an API key.

## Configuration

Raycast stores non-development MCP server entries in `mcp-config.json`. The sample
is [`mcp-config.json`](mcp-config.json):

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

To add it in Raycast:

1. Open Raycast and run **Manage MCP Servers**.
2. Choose **Show Config File in Finder** and merge `mcpServers.knolo` into
   `mcp-config.json` (or press `Cmd + N` / `Ctrl + N` in **Manage MCP Servers**
   and paste the JSON block).
3. Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
   config pointing at a pinned local Knowledge Image.

A missing or relative path fails closed. `npx` and Node 20+ must be on the
`PATH` Raycast uses. The server does not listen on a port.

## Smoke test

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/raycast/smoke.mjs
```

`smoke.mjs` validates `mcp-config.json`, checks that both a missing config and a
mismatched `sha256` pin fail closed, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) over stdio with `@knolo/mcp`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and
`knolo_get`, confirms a `qr_` receipt file is written to `auditDir`, and
verifies + cites that live receipt with `knolo receipt export --redact`,
`knolo receipt verify`, and `knolo receipt cite`. It does not call `npx` and
does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Raycast integration](../../docs/integrations/raycast.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

# Amp

MCP server config for [Amp](https://ampcode.com). The server runs locally
over stdio and does not need an API key.

## Configuration

Amp reads local MCP servers from the literal dotted key `amp.mcpServers` in
`~/.config/amp/settings.json` (global) or `.amp/settings.json` (workspace).
The key is one flat string with a dot in it, not a nested `amp` object. The
sample is [`settings.json`](settings.json):

```json
{
  "amp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Amp uses.

The same server can be added from the CLI:

```bash
amp mcp add knolo -- npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

A server declared in workspace settings (`.amp/settings.json`) does not run
until it is approved with `amp mcp approve knolo`. The server does not
listen on a port and there is no remote URL.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/amp/smoke.mjs
```

`smoke.mjs` validates `settings.json` (including that the key is the literal
dotted string, not a nested object), mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not
contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Amp integration](../../docs/integrations/amp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

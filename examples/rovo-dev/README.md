# Atlassian Rovo Dev CLI

MCP server config for Atlassian Rovo Dev CLI (`acli rovodev`). The server runs
over local stdio and does not call a model or need an API key.

## Configuration

Rovo Dev CLI reads local MCP server definitions from `~/.rovodev/mcp.json` (open
it in your editor with `acli rovodev mcp`). The sample is
[`mcp.json`](mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "transport": "stdio"
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` used by `acli rovodev`.
In interactive mode, run `/mcp` to view the `knolo` server status, inspect its
tools, or toggle it on and off. The server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/rovo-dev/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and
`knolo_get` over stdio, confirms a `qr_` receipt file is written to `auditDir`,
and confirms that both a missing config and a mismatched SHA-256 pin fail
closed. It does not call `npx`, `acli`, or the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Rovo Dev CLI integration](../../docs/integrations/rovo-dev.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

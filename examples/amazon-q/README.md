# Amazon Q Developer CLI

MCP server config for [Amazon Q Developer CLI](https://docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/command-line-mcp.html). The server runs over
stdio and does not need an API key.

## Configuration

Amazon Q Developer CLI loads MCP server definitions from
`~/.aws/amazonq/mcp.json` (global) or `.amazonq/mcp.json` (workspace-scoped).
The sample is [`mcp.json`](mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Amazon Q Developer CLI
uses. The server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/amazon-q/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and
`knolo_get` over stdio, confirms a `qr_` receipt file is written to `auditDir`,
and confirms that a missing config fails closed. It does not call `npx` and
does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Amazon Q Developer CLI integration](../../docs/integrations/amazon-q.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

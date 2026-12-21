# opencode

MCP server config for [OpenCode](https://opencode.ai). The server runs
over stdio and does not need an API key.

## Configuration

```json
{
  "mcp": {
    "servers": {
      "knolo": {
        "type": "local",
        "command": [
          "npx",
          "-y",
          "@knolo/mcp@0.2.6",
          "--config",
          "/absolute/knolo-mcp.json"
        ],
        "codemode": false
      }
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH.

## Install

Add the `mcp.servers.knolo` entry to your project `opencode.json`, or use
the CLI:

```bash
opencode mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Set `codemode` to `false` so the Knolo tools stay on the tool list.
OpenCode prefixes tool names with the server name, so the session shows
`knolo_knolo_search`, `knolo_knolo_get`, `knolo_knolo_verify`, and
`knolo_knolo_status`.

## Smoke test

From the repository root:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/opencode/smoke.mjs
```

`smoke.mjs` validates `opencode.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx`, contact the
network, or install OpenCode.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Related

- [OpenCode integration](../../docs/integrations/opencode.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

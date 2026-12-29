# qwen-code

MCP server config for [Qwen Code](https://github.com/QwenLM/qwen-code). The
server runs over stdio and does not need an API key. The host owns the model.

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. The path must be absolute;
`~` and relative paths are not expanded. `npx` and Node 20+ must be on the
PATH.

## Install

Add the `mcpServers.knolo` block from [`settings.json`](settings.json) into
Qwen Code's `settings.json` (user scope, or `.qwen/settings.json` in a
project), or use the CLI:

```bash
qwen mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Settings-based servers hot reload in interactive sessions. In an untrusted
folder the session skips MCP connections; a project-scope server pending
approval can be approved with `qwen mcp approve knolo`. `--bare` and
`--safe-mode` ignore `settings.json` and `.mcp.json`; pass `--mcp-config`
instead.

## Smoke

`node examples/qwen-code/smoke.mjs` validates `settings.json`, writes an
absolute `knolo-mcp.json` for the pinned demo image in
[`examples/glama`](../glama/README.md), starts the workspace stdio server,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search`,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx`, does not contact the
network, and does not call a model.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Related

- [Qwen Code integration](../../docs/integrations/qwen-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

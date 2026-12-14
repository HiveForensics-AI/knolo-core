# Warp

MCP server config for [Warp](https://www.warp.dev). The server runs over
stdio and does not need an API key.

## Configuration

Add the `mcpServers.knolo` entry from [`.mcp.json`](.mcp.json) in **Settings >
Agents > MCP servers** using **+ Add** and paste the JSON snippet, or copy the
file to `~/.warp/.mcp.json` for global use or `.warp/.mcp.json` at the
repository root for project-scoped use. Project-scoped servers never
auto-spawn; toggle them on per session from the MCP servers page. Global Warp
servers auto-spawn by default.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on `PATH` Warp uses. Warp launches the
command and shuts it down on exit. The server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/warp/smoke.mjs
```

`smoke.mjs` validates `.mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` or contact the
network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Warp integration](../../docs/integrations/warp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

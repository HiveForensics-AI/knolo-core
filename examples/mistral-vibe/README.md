# Mistral Vibe

MCP server config for the [Mistral Vibe CLI](https://github.com/mistralai/mistral-vibe).
The server runs over stdio and does not need an API key.

## Configuration

Vibe reads local stdio MCP servers from `[[mcp_servers]]` entries in
`~/.vibe/config.toml` (user) or `.vibe/config.toml` (project root). The sample
is [`config.toml`](config.toml):

```toml
[[mcp_servers]]
name = "knolo"
transport = "stdio"
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Vibe uses. The server
does not listen on a port.

You can also add the same stdio server with the Vibe CLI:

```bash
vibe mcp add knolo \
  --transport stdio \
  --command npx \
  --arg=-y \
  --arg @knolo/mcp@0.2.6 \
  --arg=--config \
  --arg /absolute/knolo-mcp.json
```

Vibe lists MCP server names up front and finds tools through tool search. The
optional `prompt` field describes what the server is for. The Knolo example
uses absolute paths, so it does not set `cwd`.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mistral-vibe/smoke.mjs
```

`smoke.mjs` validates `config.toml`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx`, `vibe`, or the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Mistral Vibe integration](../../docs/integrations/mistral-vibe.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

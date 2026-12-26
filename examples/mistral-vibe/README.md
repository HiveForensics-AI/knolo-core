# Mistral Vibe

MCP server config for the [Mistral Vibe CLI](https://docs.mistral.ai/vibe/code/cli/mcp-servers).
The server runs over stdio and does not need an API key.

## Configuration

Vibe reads MCP servers from `[[mcp_servers]]` entries in
`~/.vibe/config.toml` (user level) or `.vibe/config.toml` at a project root.
Append the sample in [`config.toml`](config.toml) to one of those files:

```toml
[[mcp_servers]]
name = "knolo"
transport = "stdio"
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
```

Or register the same server from the command line, which writes it to your
user `config.toml`:

```bash
vibe mcp add knolo --transport stdio --command npx \
  --arg=-y --arg=@knolo/mcp@0.2.6 --arg=--config --arg=/absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Vibe uses. The
server does not listen on a port, so the entry has no `url`, and it needs no
`env` secrets. stdio servers run locally and do not use OAuth.

Tools are exposed as `knolo_<tool>`, for example `knolo_knolo_search`.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mistral-vibe/smoke.mjs
```

`smoke.mjs` validates `config.toml`, mounts the pinned demo image in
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

- [Mistral Vibe integration](../../docs/integrations/mistral-vibe.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

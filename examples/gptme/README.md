# gptme

MCP client config for [gptme](https://gptme.org), the open-source terminal
agent. The Knolo server runs locally over stdio and does not need an API key.
Knolo does not call a model; gptme owns the model.

## Configuration

gptme reads MCP servers from the `[mcp]` table in either the project config
(`gptme.toml` in your workspace) or the global config
(`~/.config/gptme/config.toml`). The sample is [`gptme.toml`](gptme.toml):

```toml
[mcp]
enabled = true
auto_start = true

[[mcp.servers]]
name = "knolo"
enabled = true
command = "npx"
args = ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` gptme uses. The
server does not listen on a port and there is no remote URL.

Verify the merged configuration from your workspace directory:

```bash
gptme-util mcp list
gptme-util mcp test knolo
```

Inside a gptme session, `/mcp list` shows loaded servers and
`/mcp load knolo` starts the server if `auto_start` is off.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/gptme/smoke.mjs
```

`smoke.mjs` validates `gptme.toml` (MCP enabled, stdio `npx` command,
pinned `@knolo/mcp@0.2.5`, absolute `--config` path), mounts the pinned demo
image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, and
`knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not
call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [gptme integration](../../docs/integrations/gptme.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [gptme MCP documentation](https://gptme.org/docs/mcp.html)

---

## License

Apache-2.0

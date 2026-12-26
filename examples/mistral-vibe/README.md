# Mistral Vibe CLI

MCP server config for [Mistral Vibe CLI](https://github.com/mistralai/mistral-vibe).
The server runs over stdio and does not need an API key.

## Configuration

Mistral Vibe reads local stdio MCP server definitions from `[[mcp_servers]]`
entries in `~/.vibe/config.toml` (user) or `.vibe/config.toml` (project). The
sample is [`config.toml`](config.toml):

```toml
[[mcp_servers]]
name = "knolo"
transport = "stdio"
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
```

You can also register the server with the Vibe CLI:

```sh
vibe mcp add knolo --transport stdio -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Mistral Vibe uses. The
server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mistral-vibe/smoke.mjs
```

`smoke.mjs` parses `config.toml` and validates the `[[mcp_servers]]` entry,
mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a
temporary `knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`,
`knolo_search`, and `knolo_verify` over stdio, confirms a `qr_` receipt file is
written to `auditDir`, and confirms that missing or relative config paths fail
closed. It does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Mistral Vibe CLI integration](../../docs/integrations/mistral-vibe.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

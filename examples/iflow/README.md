# iFlow CLI

MCP server config for [iFlow CLI](https://platform.iflow.cn/en/cli/examples/mcp).
The server runs over stdio and does not need an API key.

## Configuration

iFlow CLI reads MCP server definitions from `~/.iflow/settings.json` (user
scope) or `.iflow/settings.json` in a project folder (project scope). Merge
the `mcpServers.knolo` entry from [`settings.json`](settings.json) into that
file, or register it from the command line:

```bash
iflow mcp add-json --scope user knolo '{"command":"npx","args":["-y","@knolo/mcp@0.2.5","--config","/absolute/knolo-mcp.json"],"trust":false,"includeTools":["knolo_search","knolo_get","knolo_verify","knolo_status"]}'
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` iFlow CLI uses. The
server does not listen on a port.

Two iFlow-specific settings are set on purpose:

- `"trust": false` keeps iFlow's confirmation prompt for Knolo tool calls
  instead of auto-approving them.
- `"includeTools"` whitelists only the four read-only tools a mount without a
  `kar` block exposes. If your mount adds a `kar` block and you want
  `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`, add
  them to the list explicitly; `excludeTools` would take precedence over
  `includeTools` if a tool appeared in both.

Check the registration with `iflow mcp list` or `/mcp list` inside iFlow CLI.
When several MCP servers expose a tool with the same name, iFlow prefixes the
tool name with the server alias (for example `knolo__knolo_search`).

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/iflow/smoke.mjs
```

`smoke.mjs` validates `settings.json` (including the pinned version, the
absolute `--config` path, `trust: false`, and the read-only `includeTools`
whitelist), mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx`, does not need an
iFlow account, and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [iFlow CLI integration](../../docs/integrations/iflow.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

# Aider

MCP server config for [Aider](https://aider.chat) (0.73+, MCP client over
stdio). The Knolo server does not need an API key; Aider's own model key
stays in your Aider setup and is never sent to Knolo.

## Configuration

Either pass the server on the command line:

```bash
aider --mcp-server "npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json"
```

or copy [`.aider.conf.yml`](.aider.conf.yml) to your project root (or
`~/.aider.conf.yml`):

```yaml
mcp-servers:
  - "npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json"
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on your `PATH`. The server
does not listen on a port and no query leaves the machine.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/aider/smoke.mjs
```

`smoke.mjs` validates `.aider.conf.yml`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx`, does not start
Aider, and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.
Reference tools in Aider chat as your Aider version documents (tool names
are listed at startup).

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Aider integration](../../docs/integrations/aider.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

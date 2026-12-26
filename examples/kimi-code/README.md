# Kimi Code

MCP server config for [Kimi Code CLI](https://github.com/MoonshotAI/kimi-code).
The server runs over stdio and does not need an API key.

## Configuration

Kimi Code reads MCP server definitions from `~/.kimi-code/mcp.json` (user
level, or `$KIMI_CODE_HOME/mcp.json` when `KIMI_CODE_HOME` is set) and from
`.kimi-code/mcp.json` at a repository root (project level). When both define
the same server name, the project entry wins. The sample is
[`mcp.json`](mcp.json):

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

Copy the sample to one of those locations, or add the server interactively
with `/mcp-config` in the TUI and check it with `/mcp`. Replace
`/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Kimi Code uses. The
server does not listen on a port, so the entry has no `url`, and it needs no
`env` secrets.

Project-level servers in an untrusted folder appear in Kimi Code's
workspace trust prompt. Review the launch command before trusting the
folder, because trusting it enables the project's MCP servers.

Tools are named `mcp__knolo__<tool>`, for example `mcp__knolo__knolo_search`.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/kimi-code/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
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

- [Kimi Code integration](../../docs/integrations/kimi-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

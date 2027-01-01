# DeepChat

MCP server config for [DeepChat](https://github.com/ThinkInAIXYZ/deepchat),
the open-source local-first desktop AI client. The Knolo server runs over
stdio and does not need an API key.

## Configuration

DeepChat manages MCP servers in its settings UI (**Settings → MCP → Add
Server**) rather than a hand-edited file, and it ships a built-in Node.js
runtime so `npx`-based stdio servers work without a separate Node install.
Add a stdio server named `knolo` with:

- Command: `npx`
- Args: `-y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json`

The equivalent `mcpServers` JSON block is [`mcp_config.json`](mcp_config.json),
for DeepChat's JSON import / one-click install flows:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative
path fails closed. The server does not listen on a port. If DeepChat's
built-in runtime cannot resolve `npx` on your machine, point the command at
your system `npx` by absolute path instead.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/deepchat/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`
(agent id `deepchat`), runs `initialize`, `tools/list`, `knolo_status` and
`knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not
call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify` and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify` and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [DeepChat integration](../../docs/integrations/deepchat.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0

## Offline config check (no server needed)

```bash
node --test examples/deepchat/config-check.test.mjs  # pinned package, absolute --config, no embedded secrets
```

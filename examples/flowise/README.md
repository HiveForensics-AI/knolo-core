# flowise

One [Flowise](https://docs.flowiseai.com/) Custom MCP flow reads a pinned
Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4` over stdio. The server is
stdio only. The host owns the model. This example does not call one and does
not read an API key.

`flow.json` wires a **Custom MCP (`customMCP_0`)** node to a **Tool Agent
(`toolAgent_0`)** node with:

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your config file
after importing `flow.json` into Flowise.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` built:

```bash
node --test examples/flowise/smoke.mjs
```

The smoke validates the published `@knolo/mcp@0.2.4` pin in `flow.json`,
launches the stdio MCP server against a temporary pinned fixture, lists the
four tools (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`),
runs `knolo_verify`, `knolo_search`, and `knolo_get`, checks the `qr_` receipt
id and `sha256-` state root, and confirms `AUDIT_UNAVAILABLE` when `auditDir`
cannot be created.

The integration page is
[docs/integrations/flowise.md](../../docs/integrations/flowise.md). Server
config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
